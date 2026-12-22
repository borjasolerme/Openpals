import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import type { AutomationIdea, AutomationIdeaDecision, AutomationIdeasState } from "../shared/automation-ideas.ts";
import { writeFileAtomic } from "./atomic.ts";
import { modelJson } from "./model-json.ts";
import { newestThatFit } from "./text-budget.ts";
import { routineProposalSchema } from "./routine-request-schemas.ts";
import { normalizedOperation } from "./routine-requests.ts";
import type { RoutineManager } from "./routines.ts";
import type { SideJobText } from "./side-jobs.ts";

export const REVIEW_WEEKDAY = 1;
export const REVIEW_HOUR = 9;
const CHECK_MS = 30 * 60_000;
const FIRST_CHECK_MS = 2 * 60_000;
const WEEK_MS = 7 * 24 * 60 * 60_000;
const IDEAS_PER_BOT = 2;
const IDEAS_PER_WEEK = 6;
const CHECKS_PER_WEEK = 3;
const MIN_EVIDENCE = 2;
const DECLINED_KEPT = 200;
const DECLINED_SHOWN_MS = 26 * WEEK_MS;
const CONVERSATION_CHARS = 14_000;
const REVIEW_TIMEOUT_MS = 4 * 60_000;

export interface IdeaBot {
  id: string;
  name: string;
  threadId: string;
}

export interface IdeaRoutineRun {
  at: number;
  status: string;
  note?: string;
}

export interface IdeaRoutine {
  id: string;
  name: string;
  instructions: string;
  schedule: unknown;
  enabled: boolean;
  updatedAt: number;
  hasCheck: boolean;
  runs: IdeaRoutineRun[];
}

/** An automation whose week was mostly runs with nothing to tell, and the card that offers it a check. */
export interface CheckIdea {
  botId: string;
  routineId: string;
  title: string;
  why: string;
  meta: string;
  /** What the person's yes sends to the bot. */
  request: string;
}

export interface AutomationIdeasDeps<Person = unknown> {
  file: string;
  now?: () => number;
  enabled: () => boolean;
  bots: () => IdeaBot[];
  conversation: (botId: string, since: number) => string[];
  routines: (botId: string) => IdeaRoutine[];
  manager: () => RoutineManager | null;
  engine: (botId: string) => SideJobText | null;
  busy: (botId: string) => boolean;
  needChecks: () => CheckIdea[];
  submit: (botId: string, threadId: string, proposal: unknown) => Promise<void>;
  ask: (person: Person, message: { ideaId: string; botId: string; threadId: string; text: string }) => Promise<void>;
  announce: (ideas: AutomationIdea[]) => void;
  changed: (state: AutomationIdeasState) => void;
  timeZone?: () => string;
  log?: (line: string) => void;
}

const proposalShape = z.union([
  z.object({ action: z.literal("create") }).passthrough(),
  z.object({ action: z.literal("update"), routineId: z.string() }).passthrough(),
]);

const ideaReplySchema = z.object({
  ideas: z.array(z.object({
    kind: z.enum(["new", "better"]),
    title: z.string().trim().min(3).max(90),
    why: z.string().trim().min(3).max(220),
    meta: z.string().trim().max(60).optional().default(""),
    evidence: z.number().int().min(0).max(1_000),
    proposal: proposalShape,
  }).passthrough()).max(10),
});

const storedIdeaSchema = z.object({
  id: z.string(),
  botId: z.string(),
  kind: z.enum(["new", "better", "check"]),
  title: z.string(),
  why: z.string(),
  meta: z.string(),
  routineId: z.string().optional(),
  createdAt: z.number(),
  proposal: z.unknown(),
  routineUpdatedAt: z.number().optional(),
  request: z.string().optional(),
});
type StoredIdea = z.infer<typeof storedIdeaSchema>;

const declinedSchema = z.object({
  botId: z.string(),
  kind: z.enum(["new", "better", "check"]),
  title: z.string(),
  routineId: z.string().optional(),
  at: z.number(),
});
type Declined = z.infer<typeof declinedSchema>;

const fileSchema = z.object({
  version: z.literal(1),
  since: z.number(),
  lastReviewAt: z.number().optional(),
  batchId: z.string().optional(),
  pending: z.array(storedIdeaSchema).catch([]),
  declined: z.array(declinedSchema).catch([]),
});
type IdeasFile = z.infer<typeof fileSchema>;

export function lastReviewSlot(now: number): number {
  const slot = new Date(now);
  slot.setHours(REVIEW_HOUR, 0, 0, 0);
  slot.setDate(slot.getDate() - ((slot.getDay() - REVIEW_WEEKDAY + 7) % 7));
  if (slot.getTime() > now) slot.setDate(slot.getDate() - 7);
  return slot.getTime();
}

export function nextReviewSlot(now: number): number {
  const next = new Date(lastReviewSlot(now));
  next.setDate(next.getDate() + 7);
  return next.getTime();
}

export function reviewDue(file: Pick<IdeasFile, "since" | "lastReviewAt">, now: number): boolean {
  return Math.max(file.since, file.lastReviewAt ?? 0) < lastReviewSlot(now);
}

const sameTitle = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export function readIdeaReply(reply: string): z.infer<typeof ideaReplySchema>["ideas"] {
  const parsed = ideaReplySchema.safeParse(modelJson(reply));
  return parsed.success ? parsed.data.ideas : [];
}

export function reviewPrompt(input: {
  bot: IdeaBot;
  now: number;
  timeZone: string;
  conversation: string[];
  routines: IdeaRoutine[];
  declined: Declined[];
}): string {
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: input.timeZone }).format(input.now);
  const routines = input.routines.map((routine) => ({
    id: routine.id,
    name: routine.name,
    enabled: routine.enabled,
    schedule: routine.schedule,
    instructions: routine.instructions,
    runsThisWeek: routine.runs.map((run) => ({ at: new Date(run.at).toISOString(), status: run.status, ...(run.note ? { note: run.note } : {}) })),
  }));
  const declined = input.declined.map((entry) => `- ${entry.kind === "better" ? `change to ${entry.routineId ?? "an automation"}: ` : ""}${entry.title}`);
  return [
    `You review one week of a person's conversations with their AI helper "${input.bot.name}" in Openpals, and the automations (scheduled routines) it runs. Suggest at most ${IDEAS_PER_BOT} cards the person will accept or decline with one tap.`,
    "",
    "Card kinds:",
    '- "new": an automation worth creating because the person asked for the same kind of work at least twice this week, or plainly wants it on a schedule.',
    '- "better": a change to one of the automations below that makes it simpler or gives better results, judged from its runs, its errors and the person\'s replies: remove duplicated or contradictory rules, read only what is new since the last run, handle a failure that repeats, shorten what it reports, or fix its schedule.',
    "",
    "Rules:",
    '- Quality over quantity. Reply {"ideas": []} when nothing is clearly worth it; most weeks have nothing. Never invent a need.',
    `- Each card needs at least ${MIN_EVIDENCE} concrete pieces of evidence from the material below; set "evidence" to how many you found.`,
    "- Never repeat or rephrase an idea the person declined, and never suggest what an existing automation already does.",
    '- title: at most 60 characters, the outcome in plain words. why: one sentence, at most 140 characters, naming what you saw ("Tres lunes seguidos me pediste…"). meta: at most 40 characters, when it runs for "new" ("Lunes · 9:00"), or the key fact for "better" ("2 de 14 ejecuciones fallaron"). Write title, why and meta in the language the person writes in.',
    '- proposal for "new": {"action":"create","routine":{"name":"…","instructions":"complete standalone instructions for the bot","schedule":…}}',
    '- proposal for "better": {"action":"update","routineId":"…","changes":{only the fields that change; "instructions" must be the complete new text}}',
    '- schedule: {"type":"weekly","time":"HH:MM","weekdays":["monday",…]} or {"type":"interval","everyMinutes":N} with N from 5 to 1440.',
    "",
    'Reply with JSON only: {"ideas":[{"kind":"new"|"better","title":"…","why":"…","meta":"…","evidence":N,"proposal":{…}}]}',
    "",
    `Today: ${day} (${input.timeZone}).`,
    "",
    "Declined before (never suggest these again):",
    declined.length ? declined.join("\n") : "- none",
    "",
    "Automations it runs (JSON):",
    JSON.stringify(routines),
    "",
    "Conversations this week:",
    input.conversation.length ? input.conversation.join("\n") : "(none)",
  ].join("\n");
}


export function createAutomationIdeas<Person = unknown>(deps: AutomationIdeasDeps<Person>) {
  const now = deps.now ?? Date.now;
  const timeZone = deps.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  let reviewing = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let first: ReturnType<typeof setTimeout> | null = null;

  const read = (): IdeasFile => {
    if (existsSync(deps.file)) {
      try {
        const parsed = fileSchema.safeParse(JSON.parse(readFileSync(deps.file, "utf8")));
        if (parsed.success) return parsed.data;
        deps.log?.(`automation ideas: unreadable store, starting over: ${parsed.error.issues[0]?.message ?? "invalid"}`);
      } catch (error) {
        deps.log?.(`automation ideas: unreadable store, starting over: ${(error as Error).message}`);
      }
    }
    const fresh: IdeasFile = { version: 1, since: now(), pending: [], declined: [] };
    write(fresh);
    return fresh;
  };
  const write = (file: IdeasFile) => writeFileAtomic(deps.file, `${JSON.stringify(file, null, 2)}\n`);

  const visible = (idea: StoredIdea, bots: ReadonlySet<string>) => bots.has(idea.botId);
  const wire = ({ proposal: _proposal, routineUpdatedAt: _revision, request: _request, ...idea }: StoredIdea): AutomationIdea => idea;

  function state(): AutomationIdeasState {
    const file = read();
    const bots = new Set(deps.bots().map((bot) => bot.id));
    return {
      batchId: file.batchId ?? null,
      ideas: file.pending.filter((idea) => visible(idea, bots)).map(wire),
      reviewing,
      lastReviewAt: file.lastReviewAt ?? null,
      nextReviewAt: deps.enabled() ? nextReviewSlot(now()) : null,
    };
  }
  const changed = () => deps.changed(state());

  function problem(botId: string, proposal: unknown): string | null {
    const manager = deps.manager();
    if (!manager) return "Automations are not ready yet.";
    const parsed = routineProposalSchema.safeParse(proposal);
    if (!parsed.success || (parsed.data.action !== "create" && parsed.data.action !== "update")) return "Not a create or update proposal.";
    try {
      normalizedOperation(manager, botId, parsed.data, now());
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  async function reviewBot(bot: IdeaBot, file: IdeasFile, since: number): Promise<StoredIdea[]> {
    const engine = deps.engine(bot.id);
    if (!engine) {
      deps.log?.(`automation ideas: skipped ${bot.id}: no engine can make a one-off text call`);
      return [];
    }
    const conversation = newestThatFit(deps.conversation(bot.id, since), CONVERSATION_CHARS);
    const routines = deps.routines(bot.id);
    if (conversation.length < MIN_EVIDENCE && !routines.some((routine) => routine.runs.length > 0)) return [];
    const declined = file.declined.filter((entry) => entry.botId === bot.id && now() - entry.at < DECLINED_SHOWN_MS);
    const prompt = reviewPrompt({ bot, now: now(), timeZone: timeZone(), conversation, routines, declined });
    const reply = await engine.generateText(prompt, { timeoutMs: REVIEW_TIMEOUT_MS });
    const suggested = readIdeaReply(reply);
    deps.log?.(`automation ideas: ${bot.id} suggested ${suggested.length}`);
    const kept: StoredIdea[] = [];
    for (const idea of suggested) {
      if (kept.length >= IDEAS_PER_BOT || idea.evidence < MIN_EVIDENCE) continue;
      const routineId = idea.proposal.action === "update" ? String(idea.proposal.routineId) : undefined;
      if ((idea.kind === "better") !== Boolean(routineId)) continue;
      const routine = routineId ? routines.find((candidate) => candidate.id === routineId) : undefined;
      if (routineId && !routine) continue;
      const name = idea.proposal.action === "create" ? (idea.proposal as { routine?: { name?: unknown } }).routine?.name : undefined;
      if (typeof name === "string" && routines.some((existing) => sameTitle(existing.name, name))) continue;
      if (declined.some((entry) => sameTitle(entry.title, idea.title) || (routineId && entry.routineId === routineId && now() - entry.at < 4 * WEEK_MS))) continue;
      const refusal = problem(bot.id, idea.proposal);
      if (refusal) {
        deps.log?.(`automation ideas: dropped an idea for ${bot.id}: ${refusal}`);
        continue;
      }
      kept.push({
        id: randomUUID(),
        botId: bot.id,
        kind: idea.kind,
        title: idea.title.slice(0, 80),
        why: idea.why.slice(0, 200),
        meta: idea.meta.slice(0, 50),
        ...(routineId ? { routineId } : {}),
        createdAt: now(),
        proposal: idea.proposal,
        ...(routine ? { routineUpdatedAt: routine.updatedAt } : {}),
      });
    }
    return kept;
  }

  function checkIdeas(file: IdeasFile): StoredIdea[] {
    const declined = new Set(file.declined.filter((entry) => entry.kind === "check" && now() - entry.at < DECLINED_SHOWN_MS).map((entry) => entry.routineId));
    return deps.needChecks().filter((idea) => !declined.has(idea.routineId)).slice(0, CHECKS_PER_WEEK)
      .map((idea) => ({ ...idea, id: randomUUID(), kind: "check" as const, createdAt: now(), proposal: null }));
  }

  async function review(): Promise<number> {
    if (reviewing) return 0;
    reviewing = true;
    changed();
    const at = now();
    let found: StoredIdea[] = [];
    try {
      const file = read();
      const since = Math.max(at - WEEK_MS, 0);
      found = checkIdeas(file);
      const checked = new Set(found.map((idea) => idea.routineId));
      for (const bot of deps.bots()) {
        if (found.length >= IDEAS_PER_WEEK) break;
        if (deps.busy(bot.id)) continue;
        try {
          found = found.concat((await reviewBot(bot, file, since)).filter((idea) => !idea.routineId || !checked.has(idea.routineId)));
        } catch (error) {
          deps.log?.(`automation ideas: review of ${bot.id} failed: ${(error as Error).message}`);
        }
      }
      found = found.slice(0, IDEAS_PER_WEEK);
      const latest = read();
      latest.lastReviewAt = at;
      if (found.length) {
        latest.pending = found;
        latest.batchId = randomUUID();
      }
      write(latest);
      return found.length;
    } finally {
      reviewing = false;
      changed();
      if (found.length) deps.announce(found.map(wire));
    }
  }

  async function decide(id: string, decision: AutomationIdeaDecision, person: Person): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
    const file = read();
    const idea = file.pending.find((candidate) => candidate.id === id);
    const bot = idea && deps.bots().find((candidate) => candidate.id === idea.botId);
    if (!idea || !bot) return { ok: false, status: 404, error: "That idea is gone." };
    const drop = () => {
      const latest = read();
      latest.pending = latest.pending.filter((candidate) => candidate.id !== id);
      if (decision === "no") {
        latest.declined = [...latest.declined, { botId: idea.botId, kind: idea.kind, title: idea.title, ...(idea.routineId ? { routineId: idea.routineId } : {}), at: now() }].slice(-DECLINED_KEPT);
      }
      write(latest);
      changed();
    };
    if (decision === "no") {
      drop();
      return { ok: true };
    }
    if (idea.routineId) {
      const current = deps.routines(idea.botId).find((routine) => routine.id === idea.routineId);
      if (!current || (idea.kind === "check" ? current.hasCheck : current.updatedAt !== idea.routineUpdatedAt)) {
        drop();
        return { ok: false, status: 409, error: "That automation changed since the review, so this suggestion no longer fits." };
      }
    }
    try {
      if (idea.request) await deps.ask(person, { ideaId: idea.id, botId: idea.botId, threadId: bot.threadId, text: idea.request });
      else await deps.submit(idea.botId, bot.threadId, idea.proposal);
    } catch (error) {
      return { ok: false, status: 422, error: error instanceof Error ? error.message : String(error) };
    }
    drop();
    return { ok: true };
  }

  const tick = () => {
    if (!deps.enabled() || reviewing) return;
    try {
      if (!reviewDue(read(), now())) return;
    } catch (error) {
      deps.log?.(`automation ideas: ${(error as Error).message}`);
      return;
    }
    void review().catch((error) => deps.log?.(`automation ideas: ${(error as Error).message}`));
  };

  return {
    state,
    review,
    decide,
    start() {
      if (timer) return;
      first = setTimeout(tick, FIRST_CHECK_MS);
      timer = setInterval(tick, CHECK_MS);
      first.unref?.();
      timer.unref?.();
    },
    stop() {
      if (first) clearTimeout(first);
      if (timer) clearInterval(timer);
      first = null;
      timer = null;
    },
  };
}

export type AutomationIdeas<Person = unknown> = ReturnType<typeof createAutomationIdeas<Person>>;
