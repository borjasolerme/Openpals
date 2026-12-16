import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import type { Nudge, NudgesState } from "../shared/nudges.ts";
import { writeFileAtomic } from "./atomic.ts";
import { modelJson } from "./model-json.ts";
import { newestThatFit } from "./text-budget.ts";
import type { SideJobText } from "./side-jobs.ts";

export const PLAN_HOUR = 8;
export const QUIET_FROM_HOUR = 21;
export const NUDGES_PER_DAY = 3;
const NUDGES_PER_BOT = 2;
const NUDGES_KEPT = 40;
const TICK_MS = 60_000;
const CONVERSATION_DAYS = 3;
const CONVERSATION_CHARS = 10_000;
const MEMORY_CHARS = 6_000;
const RECENT_KEPT_MS = 14 * 24 * 60 * 60_000;
const PLAN_TIMEOUT_MS = 3 * 60_000;

export interface NudgeBot {
  id: string;
  name: string;
  threadId: string;
}

export interface NudgesDeps {
  file: string;
  now?: () => number;
  enabled: () => boolean;
  bots: () => NudgeBot[];
  memory: (botId: string) => string;
  conversation: (botId: string, since: number) => string[];
  engine: (botId: string) => SideJobText | null;
  busy: (botId: string) => boolean;
  deliver: (nudge: Nudge, bot: NudgeBot) => void;
  changed: (state: NudgesState) => void;
  timeZone?: () => string;
  log?: (line: string) => void;
}

const replySchema = z.object({
  nudges: z.array(z.object({
    text: z.string().trim().min(8).max(180),
    action: z.string().trim().min(1).max(28),
    prompt: z.string().trim().min(3).max(800),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    evidence: z.string().trim().min(3).max(300),
  }).passthrough()).max(6),
});
type Suggested = z.infer<typeof replySchema>["nudges"][number];

const storedSchema = z.object({
  id: z.string(),
  botId: z.string(),
  threadId: z.string(),
  text: z.string(),
  action: z.string().optional(),
  prompt: z.string().optional(),
  dueAt: z.number(),
  fromScript: z.boolean().optional(),
  deliveredAt: z.number().optional(),
  doneAt: z.number().optional(),
});
type Stored = z.infer<typeof storedSchema>;

const fileSchema = z.object({
  version: z.literal(1),
  day: z.string(),
  asked: z.array(z.string()).catch([]),
  nudges: z.array(storedSchema).catch([]),
  mutedUntil: z.number().optional(),
  offBots: z.array(z.string()).catch([]),
  recent: z.array(z.object({ botId: z.string(), text: z.string(), at: z.number() })).catch([]),
});
type NudgesFile = z.infer<typeof fileSchema>;

export function dayKey(at: number): string {
  const day = new Date(at);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

export function atClock(at: number, clock: string): number {
  const [hours, minutes] = clock.split(":").map(Number);
  const moment = new Date(at);
  moment.setHours(hours!, minutes!, 0, 0);
  return moment.getTime();
}

export function quietAt(at: number): boolean {
  const hour = new Date(at).getHours();
  return hour >= QUIET_FROM_HOUR || hour < PLAN_HOUR;
}

export function tomorrowMorning(at: number): number {
  const next = new Date(at);
  next.setDate(next.getDate() + 1);
  next.setHours(PLAN_HOUR, 0, 0, 0);
  return next.getTime();
}

export function readNudgeReply(reply: string): Suggested[] {
  const parsed = replySchema.safeParse(modelJson(reply));
  return parsed.success ? parsed.data.nudges : [];
}

export function nudgePrompt(input: { bot: NudgeBot; now: number; timeZone: string; memory: string; conversation: string[]; recent: string[] }): string {
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: input.timeZone }).format(input.now);
  return [
    `You are "${input.bot.name}", a person's AI helper in Openpals. Decide whether anything deserves a short reminder from you TODAY, at most ${NUDGES_PER_BOT}.`,
    "",
    "A reminder is worth it only when it is concrete and about today: something the person said they would do (\"I'll write to Marc this week\"), a deadline or appointment in your notes that is today or tomorrow, or work they asked for that is still waiting on them.",
    "",
    "Rules:",
    '- Quality over quantity. Reply {"nudges": []} when nothing clearly deserves it; most days have nothing. Never invent facts or nag about vague goals.',
    "- Never repeat a reminder you already gave (listed below).",
    "- evidence: quote or name exactly what in your notes or the conversations it comes from.",
    "- text: one sentence, at most 120 characters, spoken by you to the person, in the language the person writes in.",
    '- action: 1 to 3 words for the button that gets it moving, in that language ("Escribirle", "Ver borrador").',
    "- prompt: the message the person sends you when they press the button, in their language, asking you to do that step.",
    "- time: HH:MM today when the reminder is most useful, between 08:00 and 20:30.",
    "",
    'Reply with JSON only: {"nudges":[{"text":"…","action":"…","prompt":"…","time":"HH:MM","evidence":"…"}]}',
    "",
    `Now: ${day} (${input.timeZone}).`,
    "",
    "Reminders you already gave:",
    input.recent.length ? input.recent.map((text) => `- ${text}`).join("\n") : "- none",
    "",
    "Your notes about the person:",
    input.memory.trim() || "(none)",
    "",
    `Conversations in the last ${CONVERSATION_DAYS} days:`,
    input.conversation.length ? input.conversation.join("\n") : "(none)",
  ].join("\n");
}


export function createNudges(deps: NudgesDeps) {
  const now = deps.now ?? Date.now;
  const timeZone = deps.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  let planning = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const fresh = (at: number, previous?: NudgesFile): NudgesFile => ({
    version: 1,
    day: dayKey(at),
    asked: [],
    nudges: [],
    offBots: previous?.offBots ?? [],
    recent: (previous?.recent ?? []).filter((entry) => at - entry.at < RECENT_KEPT_MS),
    ...(previous?.mutedUntil && previous.mutedUntil > at ? { mutedUntil: previous.mutedUntil } : {}),
  });
  const write = (file: NudgesFile) => writeFileAtomic(deps.file, `${JSON.stringify(file, null, 2)}\n`);
  const read = (): NudgesFile => {
    const at = now();
    let file: NudgesFile | null = null;
    if (existsSync(deps.file)) {
      try {
        const parsed = fileSchema.safeParse(JSON.parse(readFileSync(deps.file, "utf8")));
        if (parsed.success) file = parsed.data;
      } catch (error) {
        deps.log?.(`nudges: unreadable store, starting over: ${(error as Error).message}`);
      }
    }
    if (file && file.day === dayKey(at)) return file;
    const next = fresh(at, file ?? undefined);
    write(next);
    return next;
  };

  function state(): NudgesState {
    const file = read();
    const bots = new Set(deps.bots().map((bot) => bot.id));
    return {
      nudges: file.nudges
        .filter((nudge) => nudge.deliveredAt && !nudge.doneAt && bots.has(nudge.botId) && !file.offBots.includes(nudge.botId))
        .sort((a, b) => b.deliveredAt! - a.deliveredAt!)
        .map(({ dueAt: _due, doneAt: _done, fromScript: _script, ...nudge }) => ({ ...nudge, deliveredAt: nudge.deliveredAt! })),
      enabled: deps.enabled(),
      mutedUntil: file.mutedUntil && file.mutedUntil > now() ? file.mutedUntil : null,
      offBots: file.offBots,
    };
  }
  const changed = () => deps.changed(state());

  async function planBot(bot: NudgeBot, file: NudgesFile): Promise<Stored[]> {
    const engine = deps.engine(bot.id);
    if (!engine) return [];
    const at = now();
    const conversation = newestThatFit(deps.conversation(bot.id, at - CONVERSATION_DAYS * 24 * 60 * 60_000), CONVERSATION_CHARS);
    const memory = deps.memory(bot.id).slice(0, MEMORY_CHARS);
    if (!conversation.length && !memory.trim()) return [];
    const recent = file.recent.filter((entry) => entry.botId === bot.id).map((entry) => entry.text);
    const reply = await engine.generateText(nudgePrompt({ bot, now: at, timeZone: timeZone(), memory, conversation, recent }), { timeoutMs: PLAN_TIMEOUT_MS });
    const suggested = readNudgeReply(reply);
    deps.log?.(`nudges: ${bot.id} suggested ${suggested.length}`);
    const said = new Set(recent.map((text) => text.trim().toLocaleLowerCase()));
    return suggested
      .filter((nudge) => !said.has(nudge.text.trim().toLocaleLowerCase()))
      .slice(0, NUDGES_PER_BOT)
      .map((nudge) => ({
        id: randomUUID(),
        botId: bot.id,
        threadId: bot.threadId,
        text: nudge.text.slice(0, 160),
        action: nudge.action.slice(0, 28),
        prompt: nudge.prompt,
        dueAt: Math.max(atClock(at, nudge.time), at),
      }));
  }

  const waiting = (file: NudgesFile, again: boolean) =>
    deps.bots().filter((bot) => !file.offBots.includes(bot.id) && (again || !file.asked.includes(bot.id)));

  async function plan(again: boolean): Promise<Stored[]> {
    if (planning) return [];
    const file = read();
    const bots = waiting(file, again).filter((bot) => !deps.busy(bot.id));
    if (!bots.length) return [];
    planning = true;
    let planned: Stored[] = [];
    try {
      for (const bot of bots) {
        try {
          planned = planned.concat(await planBot(bot, file));
        } catch (error) {
          deps.log?.(`nudges: planning for ${bot.id} failed: ${(error as Error).message}`);
        }
      }
      planned = planned.sort((a, b) => a.dueAt - b.dueAt).slice(0, NUDGES_PER_DAY);
      const latest = read();
      latest.asked = [...new Set([...latest.asked, ...bots.map((bot) => bot.id)])];
      latest.nudges = [...latest.nudges, ...planned].slice(-NUDGES_KEPT);
      latest.recent = [...latest.recent, ...planned.map((nudge) => ({ botId: nudge.botId, text: nudge.text, at: now() }))];
      write(latest);
      return planned;
    } finally {
      planning = false;
    }
  }

  function deliver(asked: Set<string> | null): void {
    const at = now();
    const file = read();
    if (!asked && (quietAt(at) || (file.mutedUntil && file.mutedUntil > at))) return;
    const bots = new Map(deps.bots().map((bot) => [bot.id, bot]));
    let delivered = file.nudges.filter((nudge) => nudge.deliveredAt && !nudge.fromScript).length;
    const sent: Array<[Stored, NudgeBot]> = [];
    for (const nudge of file.nudges) {
      if (delivered >= NUDGES_PER_DAY) break;
      const bot = bots.get(nudge.botId);
      if (nudge.deliveredAt || nudge.doneAt || (nudge.dueAt > at && !asked?.has(nudge.id)) || !bot || file.offBots.includes(nudge.botId)) continue;
      nudge.deliveredAt = at;
      delivered++;
      sent.push([nudge, bot]);
    }
    if (!sent.length) return;
    write(file);
    for (const [nudge, bot] of sent) {
      const { dueAt: _due, doneAt: _done, fromScript: _script, ...wire } = nudge;
      deps.deliver({ ...wire, deliveredAt: at }, bot);
    }
    changed();
  }

  async function tick(): Promise<void> {
    if (!deps.enabled()) return;
    const at = now();
    if (!quietAt(at) && !planning && waiting(read(), false).length) await plan(false);
    deliver(null);
  }

  /** An automation's script left a reminder: it shows at once, with no AI, and the same line once a day. It pings the
   * person unless it is night or they muted reminders; it never counts against the bots' own daily few. */
  function fromScript(bot: NudgeBot, reminder: { text: string; action?: string; prompt?: string }): boolean {
    if (!deps.enabled()) return false;
    const at = now();
    const file = read();
    if (file.offBots.includes(bot.id)) return false;
    const same = (text: string) => text.trim().toLocaleLowerCase() === reminder.text.trim().toLocaleLowerCase();
    if (file.nudges.some((nudge) => nudge.botId === bot.id && same(nudge.text))) return false;
    const nudge: Stored = { id: randomUUID(), botId: bot.id, threadId: bot.threadId, text: reminder.text, ...(reminder.action ? { action: reminder.action } : {}),
      ...(reminder.prompt ? { prompt: reminder.prompt } : {}), dueAt: at, deliveredAt: at, fromScript: true };
    file.nudges = [...file.nudges, nudge].slice(-NUDGES_KEPT);
    write(file);
    if (!quietAt(at) && !(file.mutedUntil && file.mutedUntil > at)) {
      const { dueAt: _due, fromScript: _script, ...wire } = nudge;
      deps.deliver({ ...wire, deliveredAt: at }, bot);
    }
    changed();
    return true;
  }

  function done(id: string): boolean {
    const file = read();
    const nudge = file.nudges.find((candidate) => candidate.id === id);
    if (!nudge) return false;
    nudge.doneAt = now();
    write(file);
    changed();
    return true;
  }

  function mute(): void {
    const file = read();
    file.mutedUntil = tomorrowMorning(now());
    write(file);
    changed();
  }

  function setBot(botId: string, on: boolean): void {
    const file = read();
    file.offBots = on ? file.offBots.filter((id) => id !== botId) : [...new Set([...file.offBots, botId])];
    write(file);
    changed();
  }

  return {
    state,
    tick,
    plan,
    async planNow() {
      const planned = await plan(true);
      deliver(new Set(planned.map((nudge) => nudge.id)));
    },
    done,
    fromScript,
    mute,
    setBot,
    start() {
      if (timer) return;
      timer = setInterval(() => void tick().catch((error) => deps.log?.(`nudges: ${(error as Error).message}`)), TICK_MS);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}

export type Nudges = ReturnType<typeof createNudges>;
