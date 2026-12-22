import { describe, expect, it } from "vitest";

import type { RoutineRun } from "../shared/routines.ts";
import { checkRefusal, idleRuns, NEEDS_CHECK, REMOVES_CHECK, repeatsOften } from "./routine-check-need.ts";

const NOW = Date.parse("2026-12-22T10:00:00Z");
const cron = (expression: string) => ({ type: "cron" as const, expression, timeZone: "Europe/Madrid" });
const every = (everyMinutes: number) => ({ type: "interval" as const, everyMinutes });

describe("a schedule that repeats often", () => {
  it("is every hour or more often, whether an interval or a cron", () => {
    expect([15, 60, 61, 720].map((minutes) => repeatsOften(every(minutes), NOW))).toEqual([true, true, false, false]);
    expect(["*/15 8-23 * * *", "0 9-17 * * 1-5", "0 8,13,18,23 * * *", "0 9 * * 1"].map((expression) => repeatsOften(cron(expression), NOW))).toEqual([true, true, false, false]);
    expect(repeatsOften({ type: "daily", time: "09:00", weekdays: [1] }, NOW)).toBe(false);
  });
});

describe("a routine a bot saves with no check", () => {
  const change = { schedule: every(30), hasCheck: false, removesCheck: false };
  it("is refused when it repeats often, unless it has a check or says why not", () => {
    expect(checkRefusal(change, NOW)).toBe(NEEDS_CHECK);
    expect(checkRefusal({ ...change, hasCheck: true }, NOW)).toBeNull();
    expect(checkRefusal({ ...change, reason: "Every run writes a post." }, NOW)).toBeNull();
    expect(checkRefusal({ ...change, schedule: every(720) }, NOW)).toBeNull();
  });
  it("needs a reason to lose its check at any pace", () => {
    expect(checkRefusal({ schedule: every(720), hasCheck: false, removesCheck: true }, NOW)).toBe(REMOVES_CHECK);
  });
});

describe("a week of idle runs", () => {
  const run = (over: Partial<RoutineRun>, index: number) => ({ id: String(index), routineId: "r", status: "completed", manual: false, createdAt: NOW - index * 60_000, finishedAt: NOW - index * 60_000, output: "NOTHING NEW", ...over }) as RoutineRun;
  const week = (quiet: number, busy: number, over: Partial<RoutineRun> = {}) => [
    ...Array.from({ length: quiet }, (_, index) => run(over, index)),
    ...Array.from({ length: busy }, (_, index) => run({ output: "Answered 2 customers.", ...over }, quiet + index)),
  ];
  const routine = { id: "r", target: "bot" as const };
  it("counts when two in three or more of at least ten scheduled runs had nothing to tell", () => {
    expect(idleRuns(week(8, 4), routine, NOW)).toEqual({ quiet: 8, total: 12 });
    expect(idleRuns(week(7, 5), routine, NOW)).toBeUndefined();
    expect(idleRuns(week(9, 0), routine, NOW)).toBeUndefined();
  });
  it("leaves out runs started by hand, failed or older, and a routine that has a check", () => {
    for (const over of [{ manual: true }, { status: "failed" as const }, { finishedAt: NOW - 8 * 86_400_000 }]) expect(idleRuns(week(20, 0, over), routine, NOW)).toBeUndefined();
    expect(idleRuns(week(20, 0), { ...routine, checks: ["mail"] }, NOW)).toBeUndefined();
  });
});
