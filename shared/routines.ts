/** Routine wire shapes: the routine and run records as they ride the REST
 * snapshot and the `routine` / `routine.run` live frames. */
import type { AppEventSchedule } from "./app-events.ts";
import type { LimitResetSchedule, LimitResetScheduleInput } from "./limit-reset.ts";
import type { RoutineCronSchedule } from "./routine-schedule.ts";
import type { ModelSelection } from "./wire.ts";

export interface RoutineIntervalWindow {
  start: string;
  end: string;
}

export type RoutineSchedule =
  | RoutineCronSchedule
  | LimitResetSchedule
  | AppEventSchedule
  | { type: "once"; at: number }
  | { type: "daily"; time: string; weekdays: number[] }
  | {
    type: "interval";
    everyMinutes: number;
    anchorAt: number;
    /** Local weekdays (Sunday = 0). Missing means every day. */
    weekdays?: number[];
    /** Local wall-clock window. Missing means all day. */
    window?: RoutineIntervalWindow;
    /** Inclusive epoch-millisecond cutoff. Missing means never. */
    endsAt?: number;
  };

export type RoutineScheduleInput =
  | Extract<RoutineSchedule, { type: "once" | "daily" | "cron" | "app_event" }>
  | LimitResetScheduleInput
  | {
    type: "interval";
    everyMinutes: number;
    anchorAt: number;
    /** `null` explicitly restores the every-day default on updates. */
    weekdays?: number[] | null;
    /** `null` explicitly restores the all-day default on updates. */
    window?: RoutineIntervalWindow | null;
    /** `null` explicitly removes an existing end date on updates. */
    endsAt?: number | null;
  };

export type RoutineRunOn = "maus" | "cloud";

export type RoutineTarget = "bot" | "room-goal";
type RoutineGoalStatus =
  | "completed"
  | "needs-input"
  | "blocked"
  | "limit-reached"
  | "paused"
  | "stopped"
  | "failed";

export interface RoutineContextAttachment {
  id: string;
  kind: "file" | "image";
  name: string;
  path: string;
  size: number;
}

export type RoutineRunTrigger = "schedule" | "manual" | "webhook" | "startup";

/** A check a routine runs on each tick before any AI turn, in plain code: `calendar` reads the next 36 hours, `mail`
 * new inbox mail since the last check, `runs` other routines' finished runs. Nothing new means no AI turn. */
export type RoutineCheck = "calendar" | "mail" | "runs";
export const ROUTINE_CHECKS: readonly RoutineCheck[] = ["calendar", "mail", "runs"];

/** A JSON value a routine's script keeps or is given. */
export type RoutineScriptJson = null | boolean | number | string | RoutineScriptJson[] | { [key: string]: RoutineScriptJson };

/** A program a routine runs on each tick before any AI turn, with no AI: it returns nothing to stay quiet, or
 * `{ state?, done?, send? }` (server/routine-script.ts). `uses` lists the tools it calls, read from its code when it was
 * saved, which is what the person approved; `sha256` is the hash of `code`. */
export interface RoutineScript {
  code: string;
  args?: RoutineScriptJson;
  sha256: string;
  uses: string[];
}

/** What a routine's script did last, and what it keeps for its next run. */
export interface RoutineScriptRun {
  state?: RoutineScriptJson;
  /** Runs that ended without an error. */
  runs: number;
  /** Errors in a row; a run that ends well sets it back to 0. */
  failures: number;
  /** "reminded": it left a reminder in the bot's chat, with no AI. */
  outcome: "quiet" | "sent" | "held" | "failed" | "done" | "reminded";
  /** Its console lines, and the error of a run that failed. */
  output?: string;
  at: number;
  /** When its current streak of quiet runs began; after a week of them the bot runs once anyway. */
  quietSince?: number;
}

/** The one run a script gets right after its code is approved: what it returned and printed. Nothing it returned is
 * acted on: no send wakes the bot, and its state and done are not kept. */
export interface RoutineScriptTest {
  /** The approved code it ran. */
  sha256: string;
  ok: boolean;
  /** What the program returned, as JSON, or nothing when it returned nothing; the error when it failed. */
  returned?: string;
  error?: string;
  output?: string;
  at: number;
}

/** What a routine's runs may do. `read-and-draft`: read Gmail and Google Calendar and write reply drafts; every other
 * tool is refused outright, never turned into a card. Missing means the bot's own level. */
export type RoutineAccess = "read-and-draft";

/** Why Openpals paused a routine by itself, after its owner left: no AI of theirs is signed in here any more, they
 * removed every connected app and server, or the plan was cancelled. It turns back on once that changes. */
export type RoutineHoldCause = "plan_cancelled" | "no_engine" | "no_connections";
export const ROUTINE_HOLD_CAUSES: readonly RoutineHoldCause[] = ["plan_cancelled", "no_engine", "no_connections"];

/** What a finished run left in the chat it reports to: nothing, because it
 * found nothing to tell; a report waiting for a turn there to end; or the bot
 * message it wrote. */
export type RoutineRunReport =
  | { state: "quiet" }
  | { state: "pending" }
  | { state: "posted"; threadId: string; messageId: string };

export type RoutineRunStatus =
  | "queued"
  | "running"
  | "waiting"
  | "completed"
  | "failed"
  | "cancelled"
  | "missed";

/** Why a run started a second time by itself: its engine stalled, Openpals
 * restarted while it ran, the provider rate-limited it or failed for a moment,
 * it waited for its engine's usage limit to reset, or it failed some other way.
 * A run gets one. */
export type RoutineRetryCause = "stalled" | "restarted" | "rate_limited" | "provider" | "usage_limit" | "failed";

/** The statuses both failure indicators count: a run that went wrong and has
 * not been acknowledged. */
const ROUTINE_PROBLEM_STATUSES: readonly RoutineRunStatus[] = ["failed", "missed"];

/** A run's `attention` while it waits only on work it handed to teammates: nothing is asked of the person. */
export const ROUTINE_HANDOFF_WAIT = "Waiting for work it handed on to finish";

export function isRoutineProblemRun(run: { status: RoutineRunStatus }): boolean {
  return ROUTINE_PROBLEM_STATUSES.includes(run.status);
}

/** The logs view's status filter: every run, the composite problem set the
 * indicators count, or one exact status. */
export type RoutineRunStatusFilter = "all" | "problems" | RoutineRunStatus;

/** A week of scheduled runs, and how many of them had nothing to tell. */
export interface IdleRuns { quiet: number; total: number }

export interface Routine {
  id: string;
  name: string;
  prompt: string;
  target: RoutineTarget;
  botId: string;
  /** The room a "room-goal" runs in; none runs the goal in the bot's own one-on-one chat, a room of one. */
  groupId?: string;
  runOn: RoutineRunOn;
  enabled: boolean;
  schedule: RoutineSchedule;
  durationMinutes: number;
  /** Optional wall-clock safety limit. Missing means the run is unlimited. */
  timeoutMinutes?: number;
  overlap?: "skip" | "queue";
  /** Each run starts with the previous run's report. */
  continuity?: boolean;
  /** The model each run's thread uses instead of its bot's. Missing means the bot's model. */
  modelSelection?: ModelSelection;
  /** Also run once each time Openpals starts. */
  runOnStartup?: boolean;
  checks?: RoutineCheck[];
  /** Runs on each tick in place of checks; its `send` starts the AI run. */
  script?: RoutineScript;
  /** Why it repeats often with no check, as its bot told the person. */
  noCheck?: string;
  scriptRun?: RoutineScriptRun;
  scriptTest?: RoutineScriptTest;
  access?: RoutineAccess;
  /** When its checks last read everything and found nothing for the AI. */
  checkedAt?: number;
  /** A plain sentence while its checks cannot read an app, so a failed read never looks like nothing new. */
  checkTrouble?: string;
  /** The next time its checks have something to do on time (a reminder, meeting prep): only this may keep the
   * computer awake or wake a sleeping Cloud. */
  wakeAt?: number;
  skippedRuns?: number;
  lastSkippedAt?: number;
  failureStreak?: number;
  /** Runs that finished in the last seven days, and how many of them completed. */
  weekRuns?: { ok: number; total: number };
  /** Set when most of its scheduled runs in the last seven days found nothing to do and it has no check. */
  idleRuns?: IdleRuns;
  /** A plain sentence when the routine names a path that cannot exist on the computer that runs it. */
  warning?: string;
  /** An app-event routine: a plain sentence while its app's trigger cannot be set up or listened to. */
  eventTrouble?: string;
  /** Set while Openpals keeps it paused because its owner left; turning it on or off clears it. */
  heldFor?: RoutineHoldCause;
  attachments?: RoutineContextAttachment[];
  sourceThreadId?: string;
  resultsThreadId?: string;
  nextRunAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface RoutineRun {
  id: string;
  routineId: string;
  routineName: string;
  prompt?: string;
  durationMinutes?: number;
  timeoutMinutes?: number;
  attachments?: RoutineContextAttachment[];
  target: RoutineTarget;
  goalStatus?: RoutineGoalStatus;
  botId: string;
  groupId?: string;
  runOn: RoutineRunOn;
  scheduledFor: number;
  status: RoutineRunStatus;
  manual: boolean;
  triggerSource?: RoutineRunTrigger;
  /** "wait": a wait's follow-up started it; "app": a connected app's event. triggerSource is then "webhook" (an outside
   * event). */
  eventSource?: "wait" | "app";
  webhookId?: string;
  deliveryId?: string;
  /** Room task created for a team-goal run. */
  executionThreadId?: string;
  sourceThreadId?: string;
  resultsThreadId?: string;
  threadId?: string;
  startedAt?: number;
  finishedAt?: number;
  output?: string;
  error?: string;
  /** A failed run whose reply still came back: only a step it ran failed or wasn't allowed. */
  partial?: boolean;
  /** Set when the run used its one automatic second start, and why. */
  retried?: RoutineRetryCause;
  /** Concise, redacted question or approval reason while status is waiting,
   * or why a queued run starts later. */
  attention?: string;
  cost?: number | null;
  denials?: string[];
  report?: RoutineRunReport;
  access?: RoutineAccess;
  /** The items its routine's checks handed this run, so they are kept or released once it ends. */
  checkKey?: string;
  createdAt: number;
  seenAt?: number;
}

export interface RoutineInput {
  name: string;
  prompt: string;
  target?: RoutineTarget;
  botId: string;
  groupId?: string | null;
  runOn?: RoutineRunOn;
  enabled?: boolean;
  schedule: RoutineScheduleInput;
  durationMinutes?: number;
  /** `null` explicitly removes the limit; omission preserves it on updates. */
  timeoutMinutes?: number | null;
  overlap?: "skip" | "queue";
  /** Each run starts with the previous run's report. */
  continuity?: boolean;
  /** `null` removes it on updates; omission preserves it. */
  modelSelection?: ModelSelection | null;
  runOnStartup?: boolean;
  /** `null` explicitly removes them on updates; omission preserves them. */
  checks?: RoutineCheck[] | null;
  access?: RoutineAccess | null;
  attachments?: RoutineContextAttachment[];
  /** Omission preserves routing; null resets it to the bot's main thread. */
  resultsThreadId?: string | null;
}
