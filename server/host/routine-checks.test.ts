import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { SourceError, type CalendarEvent, type ConnectedReads, type EmailHeader, type ReadApp } from "../connected-reads.ts";
import type { Routine, RoutineRun } from "../routines.ts";
import { CHECKS_FILE, createRoutineChecks } from "./routine-checks.ts";

const MINUTE = 60_000;
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function setup(options: { fenced?: boolean; may?: (app: ReadApp) => boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "openpals-routine-checks-"));
  dirs.push(dir);
  let now = Date.parse("2026-10-22T08:00:00Z");
  const inbox: EmailHeader[] = [];
  const events: CalendarEvent[] = [];
  const failing: Partial<Record<ReadApp, string>> = {};
  const several = new Set<ReadApp>();
  const calls: string[] = [];
  const runs: RoutineRun[] = [];
  const reads: ConnectedReads = {
    connected: async () => ({ gmail: true, googlecalendar: true }),
    session: () => ({
      async address() { calls.push("address"); if (failing.gmail) throw new SourceError("gmail", failing.gmail, several.has("gmail")); return "me@x.test"; },
      async events() { calls.push("events"); if (failing.googlecalendar) throw new SourceError("googlecalendar", failing.googlecalendar, several.has("googlecalendar")); return events; },
      async emails(since, limit) {
        calls.push("emails");
        if (failing.gmail) throw new SourceError("gmail", failing.gmail, several.has("gmail"));
        const found = inbox.filter((email) => email.at >= since).sort((a, b) => b.at - a.at);
        return { emails: found.slice(0, limit), more: found.length > limit };
      },
    }),
  };
  const checks = createRoutineChecks({
    dataDir: dir, reads, now: () => now, mayRead: (_bot, app) => options.may?.(app) ?? true, fenced: () => options.fenced ?? true,
    timeZone: () => "UTC", runs: () => runs,
  });
  const routine = (extra: Partial<Routine> = {}): Routine => ({
    id: "watch", name: "Morning mail", prompt: "Check my day.", target: "bot", botId: "ada", runOn: "maus", enabled: true,
    schedule: { type: "interval", everyMinutes: 15, anchorAt: 0 }, durationMinutes: 30, nextRunAt: null, createdAt: now - 60 * MINUTE, updatedAt: 0,
    checks: ["calendar", "mail", "runs"], access: "read-and-draft", ...extra,
  });
  const mail = (id: string, agoMinutes: number): EmailHeader => {
    const email = { id, threadId: `t-${id}`, at: now - agoMinutes * MINUTE, from: `Sender ${id} <${id}@x.test>`, subject: `Subject ${id}`, preview: "hi" };
    inbox.push(email);
    return email;
  };
  const meeting = (id: string, startsInMinutes: number): CalendarEvent => {
    const event: CalendarEvent = { id, title: id, start: now + startsInMinutes * MINUTE, end: now + (startsInMinutes + 30) * MINUTE, allDay: false, status: "confirmed", selfDeclined: false,
      attendees: [{ email: "me@x.test", self: true, organizer: true }, { email: "ada@x.test", self: false, organizer: false }], ownedCalendar: true };
    events.push(event);
    return event;
  };
  const pending = (): Record<string, { mail: string[] }> => JSON.parse(readFileSync(join(dir, CHECKS_FILE), "utf8")).routines.watch.pending ?? {};
  return { checks, routine, mail, meeting, failing, several, calls, runs, inbox, pending, advance: (ms: number) => { now += ms; }, now: () => now, file: join(dir, CHECKS_FILE) };
}

const run = (key: string, status: RoutineRun["status"]): RoutineRun => ({
  id: `run-${key}`, routineId: "watch", routineName: "Morning mail", target: "bot", botId: "ada", runOn: "maus", scheduledFor: 0,
  status, manual: false, checkKey: key, createdAt: 0,
});

describe("a routine's checks", () => {
  it("nothing new means no run", async () => {
    const s = setup();
    expect(await s.checks.check(s.routine(), { manual: false })).toEqual({});
  });

  it("new mail and a meeting to prepare become one run; its answer being kept moves the cursor", async () => {
    const s = setup();
    s.mail("a", 5);
    s.mail("b", 3);
    s.meeting("planning", 120);
    const result = await s.checks.check(s.routine(), { manual: false });
    expect(result.run?.key).toMatch(/^chk-/);
    expect(result.run!.prompt).toContain("id a · from Sender a <a@x.test>");
    expect(result.run!.prompt).toContain("title planning");
    expect(s.pending()[result.run!.key]!.mail).toEqual(["b", "a"]);
    expect(await s.checks.check(s.routine(), { manual: false, hold: "running" })).toEqual({});
    s.checks.settled(run(result.run!.key, "completed"));
    s.advance(15 * MINUTE);
    expect((await s.checks.check(s.routine(), { manual: false })).run).toBeUndefined();
    const saved = JSON.parse(readFileSync(s.file, "utf8")).routines.watch;
    expect(saved.judged).toEqual(["b", "a"]);
    expect(Object.values(saved.meetings as Record<string, { preppedAt?: number }>).map((one) => one.preppedAt)).toEqual([expect.any(Number)]);
    expect(JSON.stringify(saved)).not.toContain("Subject a");
  });

  it("a meeting its run's answer did not prepare is settled too, never handed out every tick", async () => {
    const s = setup();
    s.meeting("review", 150);
    const first = await s.checks.check(s.routine({ checks: ["calendar"] }), { manual: false });
    s.checks.settled(run(first.run!.key, "completed"));
    s.advance(15 * MINUTE);
    expect((await s.checks.check(s.routine({ checks: ["calendar"] }), { manual: false })).run).toBeUndefined();
  });

  it("a run that fails gives its items back for the next check", async () => {
    const s = setup();
    s.mail("a", 5);
    const first = await s.checks.check(s.routine(), { manual: false });
    s.checks.settled(run(first.run!.key, "failed"));
    s.advance(15 * MINUTE);
    const again = await s.checks.check(s.routine(), { manual: false });
    expect(s.pending()[again.run!.key]!.mail).toEqual(["a"]);
  });

  it("a read that fails is trouble, never nothing new; it keeps the cursor and is not retried every tick", async () => {
    const s = setup();
    await s.checks.check(s.routine({ checks: ["mail"] }), { manual: false });
    s.advance(15 * 60_000);
    s.mail("a", 5);
    s.failing.gmail = "Connected account is not ACTIVE";
    const result = await s.checks.check(s.routine({ checks: ["mail"] }), { manual: false });
    expect(result).toEqual({ trouble: "Couldn't read Gmail. Reconnect it in Connected apps." });
    const reads = s.calls.length;
    s.advance(5 * MINUTE);
    await s.checks.check(s.routine({ checks: ["mail"] }), { manual: false });
    expect(s.calls.length).toBe(reads);
    delete s.failing.gmail;
    s.advance(15 * MINUTE);
    expect((await s.checks.check(s.routine({ checks: ["mail"] }), { manual: false })).run).toBeDefined();
  });

  it("a refused read of one of several accounts points to Connected apps, not a later try", async () => {
    const s = setup();
    s.mail("a", 5);
    s.several.add("gmail");
    s.failing.gmail = "Backend error 500";
    const result = await s.checks.check(s.routine({ checks: ["mail"] }), { manual: false });
    expect(result).toEqual({ trouble: "Couldn't read Gmail. Several accounts are connected, so I read the newest one; check or reconnect it in Connected apps." });
  });

  it("reads nothing from an app the bot may not use", async () => {
    const s = setup({ may: (app) => app !== "gmail" });
    s.mail("a", 5);
    await s.checks.check(s.routine(), { manual: false });
    expect(s.calls).toEqual(["events"]);
  });

  it("on an engine that cannot fence a read-and-draft run, starts no run", async () => {
    const s = setup({ fenced: false });
    s.mail("a", 5);
    s.meeting("standup", 8);
    expect((await s.checks.check(s.routine(), { manual: false })).run).toBeUndefined();
  });

  it("names the next time a meeting needs prep", async () => {
    const s = setup();
    const later = s.meeting("later", 6 * 60);
    const result = await s.checks.check(s.routine({ checks: ["calendar"] }), { manual: false, hold: "capped" });
    expect(result.wakeAt).toBe(later.start - 4 * 60 * MINUTE);
  });

  it("other routines' finished runs go to one run, once", async () => {
    const s = setup();
    s.runs.push({ ...run("x", "completed"), routineId: "other", routineName: "Other", checkKey: undefined, finishedAt: s.now() - MINUTE, output: "Done." });
    const first = await s.checks.check(s.routine({ checks: ["runs"] }), { manual: false });
    expect(first.run!.prompt).toContain("Other · completed · Done.");
    s.checks.settled(run(first.run!.key, "completed"));
    s.advance(MINUTE);
    expect((await s.checks.check(s.routine({ checks: ["runs"] }), { manual: false })).run).toBeUndefined();
  });

  it("a draft may answer only one of its run's threads, to that thread's sender, once", async () => {
    const s = setup();
    s.mail("a", 5);
    const { run: handed } = await s.checks.check(s.routine({ checks: ["mail"] }), { manual: false });
    const key = handed!.key;
    expect(s.checks.mayDraft(key, "t-a", "a@x.test")).toBe(true);
    expect(s.checks.mayDraft(key, "t-a", "attacker@evil.test")).toBe(false);
    expect(s.checks.mayDraft(key, "t-other", "a@x.test")).toBe(false);
    s.checks.drafted(key, "t-a");
    expect(s.checks.mayDraft(key, "t-a", "a@x.test")).toBe(false);
    expect(s.checks.mayDraft("chk-unknown", "t-a", undefined)).toBe(false);
  });

  it("a routine with checks and the bot's own access keeps its items once its run completes", async () => {
    const s = setup();
    s.mail("a", 5);
    const own = s.routine({ access: undefined, checks: ["mail"] });
    const { run: handed } = await s.checks.check(own, { manual: false });
    expect(handed!.prompt).toContain("Since the last check");
    s.checks.settled(run(handed!.key, "completed"));
    s.advance(15 * MINUTE);
    expect((await s.checks.check(own, { manual: false })).run).toBeUndefined();
  });
});
