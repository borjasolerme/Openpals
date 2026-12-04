// Routines that start when a connected app reports an event: each enabled one owns a Composio trigger instance, and
// each event that instance delivers becomes one run of the routine's bot, through the routine manager's outside-event
// queue (dedupe receipts, run history, untrusted-data provenance).
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

import type { AppEventSchedule } from "../shared/app-events.ts";
import { writeFileAtomic } from "./atomic.ts";
import type { ComposioTriggerApi } from "./composio-triggers.ts";
import { createTriggerStream, type StreamState, type TriggerEvent, type TriggerStream, type TriggerStreamDeps } from "./composio-realtime.ts";
import { DATA_DIR } from "./config.ts";
import { defuse } from "./records-block.ts";
import { redactSecrets, redactSecretsInText } from "./redact.ts";
import type { Routine, RoutineRun } from "./routines.ts";
import { webhookRunNote } from "./webhooks.ts";

type EventRoutine = Routine & { schedule: AppEventSchedule };

export interface AppEventRoutinesDeps {
  file?: string;
  now?: () => number;
  /** Null while no Composio project key is set. */
  api(): ComposioTriggerApi | null;
  routines(): readonly Routine[];
  noteTrouble(routineId: string, trouble: string | undefined): void;
  /** Queues one run; the same `deliveryId` twice answers the first run. */
  enqueue(input: {
    webhookId: string; webhookName: string; prompt: string; botId: string; runOn: Routine["runOn"]; deliveryId: string; receivedAt: number;
    eventSource: "app"; resultsThreadId?: string;
    definition: Partial<Pick<RoutineRun, "durationMinutes" | "timeoutMinutes" | "access" | "deliver">>;
  }): { id: string };
  pendingRuns(routineId: string): number;
  /** Turns a runaway routine off. */
  pause(routineId: string): void;
  resultsThread?(routine: Routine): string | undefined;
  stream?(deps: TriggerStreamDeps): TriggerStream;
}

export type AppEventOutcome = "queued" | "duplicate" | "filtered" | "rate-limited" | "unknown";

export const APP_EVENT_SUMMARY_CHARS = 6_000;
/** Runs one routine may start per minute, and unfinished runs it may hold, before further events are skipped. */
export const APP_EVENT_RATE = { perMinute: 6, pending: 3, runawaySkips: 30, runawayWindowMs: 60 * 60_000 } as const;
const SEEN_PER_ROUTINE = 500;
const RETRY_MS = 5 * 60_000;

const bindingSchema = z.object({
  routineId: z.string().min(1),
  triggerId: z.string().min(1),
  key: z.string(),
  enabled: z.boolean(),
});
type Binding = z.infer<typeof bindingSchema>;
const ledgerSchema = z.object({ version: z.literal(1), bindings: z.array(bindingSchema) });

const isEventRoutine = (routine: Routine): routine is EventRoutine => routine.schedule.type === "app_event";
const bindingKey = (schedule: AppEventSchedule) => JSON.stringify([schedule.trigger, schedule.accountId ?? "", schedule.config ?? {}]);

const NOISE_KEY = /^(?:node_id|gravatar_id|_links|avatar_url|.*_url)$/;
const KEPT_URL = /^(?:url|html_url|web_url|permalink|link)$/;

function compact(value: unknown, depth: number): unknown {
  if (typeof value === "string") return value.length > 1_000 ? `${value.slice(0, 1_000)}…` : value;
  if (value === null || typeof value !== "object") return value;
  if (depth >= 6) return Array.isArray(value) ? `[${value.length} items]` : "{…}";
  if (Array.isArray(value)) {
    const shown = value.slice(0, 20).map((item) => compact(item, depth + 1));
    return value.length > 20 ? [...shown, `…${value.length - 20} more`] : shown;
  }
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (child === null || child === undefined || child === "" || (NOISE_KEY.test(key) && !KEPT_URL.test(key))) continue;
    if (typeof child === "object" && Object.keys(child).length === 0) continue;
    out[key] = compact(child, depth + 1);
  }
  return out;
}

/** The event as the bot reads it: secrets masked, links and empty fields dropped, at most `max` characters. */
export function summarizeEventPayload(payload: unknown, max = APP_EVENT_SUMMARY_CHARS): string {
  let text: string;
  try {
    text = JSON.stringify(compact(redactSecrets(payload), 0), null, 1) ?? "";
  } catch {
    text = String(payload);
  }
  text = redactSecretsInText(text);
  return text.length <= max ? text : `${text.slice(0, max)}\n[Event truncated by Openpals]`;
}

/** A routine body that makes or keeps an app-event routine: only the owner sets one, as it reads their connected apps. */
export function appEventScheduleIn(body: unknown, existing?: Pick<Routine, "schedule">): boolean {
  const schedule = body && typeof body === "object" ? (body as { schedule?: unknown }).schedule : undefined;
  return existing?.schedule.type === "app_event" || (Boolean(schedule) && typeof schedule === "object" && (schedule as { type?: unknown }).type === "app_event");
}

export function appEventPrompt(routine: EventRoutine, event: TriggerEvent, receivedAt: number): string {
  const schedule = routine.schedule;
  return [
    webhookRunNote(routine.name),
    "[USER-CONFIGURED WEBHOOK INSTRUCTIONS]",
    routine.prompt.trim(),
    "[/USER-CONFIGURED WEBHOOK INSTRUCTIONS]",
    "",
    "[UNTRUSTED WEBHOOK EVENT DATA]",
    defuse(`App: ${schedule.toolkit}`),
    defuse(`Event: ${schedule.eventName ?? schedule.trigger}`),
    defuse(`Received: ${new Date(receivedAt).toISOString()}`),
    defuse(`Event ID: ${event.eventId}`),
    "",
    defuse(summarizeEventPayload(event.payload)),
    "[/UNTRUSTED WEBHOOK EVENT DATA]",
  ].join("\n");
}

function eventText(payload: unknown): string {
  try { return (JSON.stringify(payload) ?? "").toLowerCase(); } catch { return ""; }
}

function failure(error: unknown): string {
  const said = redactSecretsInText(error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").trim();
  return said.slice(0, 240) || "Composio did not answer";
}

export function createAppEventRoutines(deps: AppEventRoutinesDeps) {
  const file = deps.file ?? join(DATA_DIR, "app-event-triggers.json");
  const now = deps.now ?? Date.now;
  let bindings: Binding[] = [];
  try {
    bindings = ledgerSchema.parse(JSON.parse(readFileSync(file, "utf8"))).bindings;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error(`app events: ignoring unreadable ${file}`);
  }
  const setupTrouble = new Map<string, string>();
  /** Why a runaway routine was turned off, until the person turns it on again. */
  const runaway = new Map<string, string>();
  const noted = new Map<string, string | undefined>();
  let streamTrouble: string | undefined;
  const accepted = new Map<string, number[]>();
  const skipped = new Map<string, number[]>();
  const seen = new Map<string, Set<string>>();
  let syncing: Promise<void> | null = null;
  let again = false;
  let stream: TriggerStream | null = null;
  let synced = "";
  let retry: ReturnType<typeof setTimeout> | null = null;

  const save = () => {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileAtomic(file, `${JSON.stringify({ version: 1, bindings }, null, 2)}\n`, { mode: 0o600 });
  };

  const eventRoutines = () => deps.routines().filter(isEventRoutine);
  const signature = () => JSON.stringify(eventRoutines().map((routine) => [routine.id, routine.enabled, bindingKey(routine.schedule)]));

  const publishTrouble = () => {
    const routines = deps.routines();
    for (const routine of routines) {
      const listening = isEventRoutine(routine) && routine.enabled && bindings.some((binding) => binding.routineId === routine.id && binding.enabled);
      const trouble = !isEventRoutine(routine) ? undefined
        : runaway.get(routine.id) ?? setupTrouble.get(routine.id) ?? (listening ? streamTrouble : undefined);
      if ((noted.has(routine.id) ? noted.get(routine.id) : routine.eventTrouble) === trouble) continue;
      noted.set(routine.id, trouble);
      deps.noteTrouble(routine.id, trouble);
    }
    for (const id of noted.keys()) if (!routines.some((routine) => routine.id === id)) noted.delete(id);
  };

  const onState = (state: StreamState, detail?: string) => {
    if (state === "listening" || state === "stopped") streamTrouble = undefined;
    else if (state === "offline") streamTrouble = `Openpals can't hear this app's events right now (${(detail ?? "offline").slice(0, 160)}). It keeps retrying.`;
    else return;
    publishTrouble();
  };

  const ensureStream = () => {
    const api = deps.api();
    const wanted = Boolean(api) && bindings.some((binding) => binding.enabled);
    if (!wanted) {
      stream?.stop();
      stream = null;
      return;
    }
    if (stream) return;
    const make = deps.stream ?? createTriggerStream;
    stream = make({
      credentials: () => { const current = deps.api(); return current ? current.realtimeCredentials() : Promise.reject(new Error("Connected apps are not set up")); },
      authorize: (socketId, channel) => { const current = deps.api(); return current ? current.authorizeChannel(socketId, channel) : Promise.reject(new Error("Connected apps are not set up")); },
      onEvent: (event) => { receive(event); },
      onState,
    });
    stream.start();
  };

  const shared = (triggerId: string, except: Binding) => bindings.some((other) => other !== except && other.triggerId === triggerId);

  async function syncOnce(): Promise<void> {
    const api = deps.api();
    const routines = eventRoutines();
    const byId = new Map(routines.map((routine) => [routine.id, routine]));
    setupTrouble.clear();
    for (const id of runaway.keys()) if (!byId.has(id) || byId.get(id)!.enabled) runaway.delete(id);
    if (!api) {
      for (const routine of routines) if (routine.enabled) setupTrouble.set(routine.id, "Connected apps are not set up: add a Composio API key in Settings → API keys.");
      return;
    }
    for (const binding of bindings) {
      const routine = byId.get(binding.routineId);
      if (routine && bindingKey(routine.schedule) === binding.key) continue;
      try {
        if (!shared(binding.triggerId, binding)) await api.remove(binding.triggerId);
        bindings = bindings.filter((candidate) => candidate !== binding);
        save();
      } catch (error) {
        if (routine) setupTrouble.set(routine.id, `Composio could not remove this automation's old trigger: ${failure(error)}`);
        else console.warn(`app events: could not delete trigger ${binding.triggerId}; retrying later (${failure(error)})`);
      }
    }
    for (const routine of routines) {
      const binding = bindings.find((candidate) => candidate.routineId === routine.id);
      try {
        if (routine.enabled && !binding) {
          const { triggerId } = await api.upsert({ slug: routine.schedule.trigger, accountId: routine.schedule.accountId, config: routine.schedule.config ?? {} });
          bindings.push({ routineId: routine.id, triggerId, key: bindingKey(routine.schedule), enabled: true });
          save();
          await api.setEnabled(triggerId, true);
        } else if (binding && binding.enabled !== routine.enabled) {
          const othersOn = bindings.some((other) => other !== binding && other.triggerId === binding.triggerId && other.enabled);
          if (routine.enabled || !othersOn) await api.setEnabled(binding.triggerId, routine.enabled);
          binding.enabled = routine.enabled;
          save();
        }
      } catch (error) {
        setupTrouble.set(routine.id, `${routine.schedule.eventName ?? routine.schedule.trigger} could not be ${routine.enabled ? "set up" : "paused"} in ${routine.schedule.toolkit}: ${failure(error)}`);
      }
    }
  }

  /** Brings Composio's trigger instances in line with the saved routines. Calls made while one runs fold into one more. */
  function sync(): Promise<void> {
    if (syncing) {
      again = true;
      return syncing;
    }
    syncing = (async () => {
      do {
        again = false;
        try { await syncOnce(); }
        catch (error) { console.error("app events: sync failed", error); }
        publishTrouble();
        ensureStream();
      } while (again);
      synced = signature();
      if (retry) clearTimeout(retry);
      retry = setupTrouble.size ? setTimeout(() => { retry = null; void sync(); }, RETRY_MS) : null;
      retry?.unref?.();
    })().finally(() => { syncing = null; });
    return syncing;
  }

  const recent = (map: Map<string, number[]>, id: string, windowMs: number, at: number) => {
    const kept = (map.get(id) ?? []).filter((time) => at - time < windowMs);
    map.set(id, kept);
    return kept;
  };

  function receiveFor(routine: EventRoutine, event: TriggerEvent, at: number): AppEventOutcome {
    const seenHere = seen.get(routine.id) ?? new Set<string>();
    seen.set(routine.id, seenHere);
    if (seenHere.has(event.eventId)) return "duplicate";
    if (routine.schedule.match && !eventText(event.payload).includes(routine.schedule.match.toLowerCase())) {
      seenHere.add(event.eventId);
      return "filtered";
    }
    const lastMinute = recent(accepted, routine.id, 60_000, at);
    if (lastMinute.length >= APP_EVENT_RATE.perMinute || deps.pendingRuns(routine.id) >= APP_EVENT_RATE.pending) {
      const skips = recent(skipped, routine.id, APP_EVENT_RATE.runawayWindowMs, at);
      skips.push(at);
      if (skips.length >= APP_EVENT_RATE.runawaySkips) {
        skipped.delete(routine.id);
        runaway.set(routine.id, `Paused: ${routine.schedule.toolkit} sent more events than this automation can run (${skips.length} skipped in an hour). Narrow its filters, then turn it back on.`);
        deps.pause(routine.id);
      }
      return "rate-limited";
    }
    const run = deps.enqueue({
      webhookId: routine.id, webhookName: routine.name, prompt: appEventPrompt(routine, event, at), botId: routine.botId, runOn: routine.runOn,
      deliveryId: `app:${event.eventId}`, receivedAt: at, eventSource: "app", resultsThreadId: deps.resultsThread?.(routine),
      definition: {
        durationMinutes: routine.durationMinutes,
        ...(routine.timeoutMinutes === undefined ? {} : { timeoutMinutes: routine.timeoutMinutes }),
        ...(routine.access ? { access: routine.access } : {}),
        ...(routine.deliver ? { deliver: routine.deliver } : {}),
      },
    });
    seenHere.add(event.eventId);
    if (seenHere.size > SEEN_PER_ROUTINE) seenHere.delete(seenHere.values().next().value!);
    lastMinute.push(at);
    return run ? "queued" : "duplicate";
  }

  /** One delivered event: a run for each enabled routine bound to its trigger. */
  function receive(event: TriggerEvent): AppEventOutcome[] {
    const at = now();
    const routines = eventRoutines();
    const targets = bindings.filter((binding) => binding.triggerId === event.triggerId && binding.enabled)
      .flatMap((binding) => routines.filter((routine) => routine.id === binding.routineId && routine.enabled));
    if (!targets.length) return ["unknown"];
    const outcomes = targets.map((routine) => {
      try {
        return receiveFor(routine, event, at);
      } catch (error) {
        console.error(`app events: could not queue a run of ${routine.id}: ${failure(error)}`);
        return "rate-limited" as const;
      }
    });
    if (outcomes.includes("rate-limited")) publishTrouble();
    return outcomes;
  }

  return {
    sync,
    receive,
    /** A routine was saved or deleted: only a change to an app-event routine's trigger or switch reaches Composio. */
    routinesChanged() { if (signature() !== synced || bindings.some((binding) => !eventRoutines().some((routine) => routine.id === binding.routineId))) void sync(); },
    stop() { stream?.stop(); stream = null; if (retry) clearTimeout(retry); retry = null; },
    streamState: (): StreamState => stream?.state() ?? "stopped",
    bindings: (): readonly Binding[] => bindings.map((binding) => ({ ...binding })),
  };
}

export type AppEventRoutines = ReturnType<typeof createAppEventRoutines>;
