import type { RoutineRequestSchedule, RoutineRequestSnapshot } from "../shared/routine-request.ts";
import type { RoutineInput, RoutineSchedule } from "./routines.ts";

/** A routine request's schedule as the routine keeps it. */
export function asSchedule(schedule: RoutineRequestSchedule, now: number): RoutineSchedule {
  if (schedule.type === "cron" || schedule.type === "app_event") return structuredClone(schedule);
  if (schedule.type === "limit_reset") return { type: "limit_reset", engine: schedule.engine, repeat: schedule.repeat, at: null };
  if (schedule.type === "once") return { type: "once", at: schedule.at };
  if (schedule.type === "interval") {
    return {
      type: "interval",
      everyMinutes: schedule.everyMinutes,
      anchorAt: schedule.anchorAt ?? now,
      ...(schedule.weekdays === undefined ? {} : { weekdays: [...schedule.weekdays] }),
      ...(schedule.window === undefined ? {} : { window: { ...schedule.window } }),
      ...(schedule.endsAt === undefined ? {} : { endsAt: schedule.endsAt }),
    };
  }
  return { type: "daily", time: schedule.time, weekdays: [...schedule.weekdays] };
}

/** The change Undo makes to put a routine back as its snapshot shows it. */
export function restorePatch(before: RoutineRequestSnapshot, now: number): Partial<RoutineInput> {
  const schedule = asSchedule(before.schedule, now);
  return {
    name: before.name,
    prompt: before.instructions,
    runOn: before.runOn,
    schedule: schedule.type === "interval"
      ? { ...schedule, weekdays: schedule.weekdays ?? null, window: schedule.window ?? null, endsAt: schedule.endsAt ?? null }
      : schedule,
    durationMinutes: before.durationMinutes,
    timeoutMinutes: before.timeoutMinutes ?? null,
    continuity: before.continuity === true,
    overlap: before.overlap ?? "skip",
    runOnStartup: before.runOnStartup === true,
    // A snapshot never holds a script, so Undo takes away one a bot added.
    script: null,
    noCheck: before.noCheck ?? null,
  };
}
