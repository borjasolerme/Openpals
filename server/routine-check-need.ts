// Which routines a bot must give a check that runs with no AI, and which of them mostly find nothing to do.
import type { RoutineRequestSchedule } from "../shared/routine-request.ts";
import { nextCronRuns } from "../shared/routine-schedule.ts";
import type { IdleRuns, Routine, RoutineRun } from "../shared/routines.ts";
import { readRunReply } from "./automation-reports.ts";

/** The longest reason a routine may give for repeating often with no check. */
export const NO_CHECK_CHARS = 200;
const DAY_MS = 24 * 60 * 60_000;
const OFTEN_MINUTES = 60;
const OFTEN_RUNS_A_DAY = 8;
const IDLE_MIN_RUNS = 10;
const IDLE_SHARE = 2 / 3;

/** Every hour or more often: an interval of up to an hour, or a cron that starts at least eight times within one day. */
export function repeatsOften(schedule: RoutineRequestSchedule, now: number): boolean {
  if (schedule.type === "interval") return schedule.everyMinutes <= OFTEN_MINUTES;
  if (schedule.type !== "cron") return false;
  const runs = nextCronRuns(schedule, now, OFTEN_RUNS_A_DAY * 3);
  return runs.some((at, index) => {
    const last = runs[index + OFTEN_RUNS_A_DAY - 1];
    return last !== undefined && last - at < DAY_MS;
  });
}

export const NEEDS_CHECK = "This automation repeats every hour or more often, so it needs a check that looks with no AI first and wakes the bot only when there is something to do: add watch={...}, which reads a connected app or an added MCP server (trigger_info action=script gives the format and what a script can do). Only when no check can tell, or every run has work to do, send no_check_reason instead: one plain sentence in the person's language, which they see.";
export const REMOVES_CHECK = "Removing the check makes every run cost AI. If it failed, fix it: trigger_info action=script gives the format. Only when no check can work, or the person asked for this, send no_check_reason with clear_script: one plain sentence in the person's language, which they see.";

type CheckChange = { schedule: RoutineRequestSchedule; hasCheck: boolean; removesCheck: boolean; reason?: string };

/** Why a bot's new or changed routine may not go without a check, or null. */
export function checkRefusal(change: CheckChange, now: number): string | null {
  if (change.hasCheck || change.reason || change.schedule.type === "once") return null;
  if (change.removesCheck) return REMOVES_CHECK;
  return repeatsOften(change.schedule, now) ? NEEDS_CHECK : null;
}

/** The last week's scheduled AI runs of a routine without a check, when it ran at least ten times and two in three or
 * more had nothing to tell. */
export function idleRuns(runs: readonly RoutineRun[], routine: Pick<Routine, "id" | "script" | "checks" | "target">, now: number): IdleRuns | undefined {
  if (routine.script || routine.checks || routine.target !== "bot") return undefined;
  let quiet = 0, total = 0;
  for (const run of runs) {
    if (run.routineId !== routine.id || run.manual || run.status !== "completed" || (run.finishedAt ?? run.createdAt) < now - 7 * DAY_MS) continue;
    total += 1;
    if (readRunReply(run.output ?? "").quiet) quiet += 1;
  }
  return total >= IDLE_MIN_RUNS && quiet / total >= IDLE_SHARE ? { quiet, total } : undefined;
}
