import assert from "node:assert/strict";
import test from "node:test";

import { LATEST_RELEASE_API, MAC_ASSET, createAppUpdater } from "./app-update.mjs";
import {
  CHECK_INTERVAL_MS, FIRST_CHECK_DELAY_MS, MAX_CHECK_DELAY_MS, createUpdateSchedule, delayAfter, installUpdateScheduleIpc,
  parseScheduleRecord, showUpdateNotice,
} from "./update-schedule.mjs";

const HOUR = 60 * 60_000;
const BUILT = { commit: "a".repeat(40), builtAt: "2026-11-10T12:00:00.000Z" };
const NEXT = "b".repeat(40);
const LATER = "c".repeat(40);

/** setTimeout and Date.now, by hand: `advance` fires every timer that falls due and lets its async work finish. */
function fakeClock(start = Date.parse("2026-12-01T09:00:00Z")) {
  let at = start, ids = 0;
  const timers = new Map();
  const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
  return {
    now: () => at,
    setTimer: (fn, ms) => { ids += 1; timers.set(ids, { due: at + ms, fn }); return ids; },
    clearTimer: (id) => { timers.delete(id); },
    waits: () => [...timers.values()].map((timer) => timer.due - at),
    async advance(ms) {
      const end = at + ms;
      for (;;) {
        const [id, next] = [...timers.entries()].sort((a, b) => a[1].due - b[1].due)[0] ?? [];
        if (!next || next.due > end) break;
        at = next.due;
        timers.delete(id);
        next.fn();
        await settle();
      }
      at = end;
    },
  };
}

/** A GitHub that answers `commits` in turn (the last one repeats); `null` is a failed request. */
function fakeGitHub(commits) {
  const requests = [];
  let turn = 0;
  const fetch = async (url) => {
    requests.push(url);
    if (url !== LATEST_RELEASE_API) throw new Error(`unexpected request to ${url}`);
    const commit = commits[Math.min(turn, commits.length - 1)];
    turn += 1;
    if (commit === null) throw new TypeError("fetch failed");
    return Response.json({
      target_commitish: commit, published_at: "2026-11-15T09:00:00Z", draft: false, prerelease: false,
      html_url: "https://github.com/borjasolerme/Openpals/releases/tag/v2",
      assets: [{ name: MAC_ASSET, browser_download_url: `https://github.com/borjasolerme/Openpals/releases/download/v2/${MAC_ASSET}` }],
    });
  };
  return { fetch, requests };
}

function setup({ commits = [NEXT], saved = null, available = true, clock = fakeClock(), build = BUILT } = {}) {
  const github = fakeGitHub(commits);
  const states = [];
  const updater = createAppUpdater({
    platform: "darwin", packaged: true, build, executable: "/Applications/Openpals.app/Contents/MacOS/Openpals",
    fetch: github.fetch, execFile: () => { throw new Error("no command may run during a check"); },
    relaunch: () => { throw new Error("no relaunch without consent"); }, emit: (state) => states.push(state),
  });
  const disk = { record: saved };
  const notices = [];
  const schedule = createUpdateSchedule({
    available, updater, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    read: () => disk.record, write: (record) => { disk.record = structuredClone(record); },
    notify: (state) => notices.push(state.latest.commit),
  });
  return { clock, github, states, updater, schedule, disk, notices };
}

test("the first check comes shortly after launch, then one every 6 hours and never more often", async () => {
  const { clock, github, schedule } = setup({ commits: [BUILT.commit] });
  schedule.start();
  assert.deepEqual(clock.waits(), [FIRST_CHECK_DELAY_MS]);
  await clock.advance(FIRST_CHECK_DELAY_MS - 1);
  assert.equal(github.requests.length, 0);
  await clock.advance(1);
  assert.equal(github.requests.length, 1);
  assert.deepEqual(clock.waits(), [CHECK_INTERVAL_MS]);
  await clock.advance(CHECK_INTERVAL_MS - 1);
  assert.equal(github.requests.length, 1);
  await clock.advance(1);
  assert.equal(github.requests.length, 2);
  await clock.advance(24 * HOUR);
  assert.equal(github.requests.length, 6, "a day holds four more checks, one per interval");
});

test("a relaunch keeps to the interval the last check started: no check on every launch", async () => {
  const clock = fakeClock();
  const saved = { enabled: true, lastCheckAt: clock.now() - HOUR, failures: 0, notified: "" };
  const { github, schedule } = setup({ clock, saved, commits: [BUILT.commit] });
  schedule.start();
  assert.deepEqual(clock.waits(), [5 * HOUR]);
  await clock.advance(5 * HOUR - 1);
  assert.equal(github.requests.length, 0);
  await clock.advance(1);
  assert.equal(github.requests.length, 1);

  const overdue = setup({ clock: fakeClock(), saved: { enabled: true, lastCheckAt: 1, failures: 0 } });
  overdue.schedule.start();
  assert.deepEqual(overdue.clock.waits(), [FIRST_CHECK_DELAY_MS], "long overdue still waits for the app to settle");
});

test("waking from sleep works out the wait again from the saved time", async () => {
  const { clock, schedule } = setup({ commits: [BUILT.commit] });
  schedule.start();
  await clock.advance(FIRST_CHECK_DELAY_MS);
  assert.deepEqual(clock.waits(), [CHECK_INTERVAL_MS]);
  await clock.advance(HOUR);
  schedule.poke();
  assert.deepEqual(clock.waits(), [CHECK_INTERVAL_MS - HOUR], "one timer, never two");
});

test("with the setting off nothing is scheduled and nothing reaches the network", async () => {
  const { clock, github, schedule, disk } = setup({ saved: { enabled: false } });
  schedule.start();
  assert.deepEqual(clock.waits(), []);
  await clock.advance(7 * 24 * HOUR);
  assert.deepEqual(github.requests, []);
  assert.deepEqual(schedule.state(), { available: true, on: false });
  assert.deepEqual(disk.record, { enabled: false }, "reading the setting writes nothing");
});

test("turning the setting off cancels the next check; turning it on schedules one again", async () => {
  const { clock, github, schedule, disk } = setup({ commits: [BUILT.commit] });
  schedule.start();
  await clock.advance(FIRST_CHECK_DELAY_MS);
  assert.equal(github.requests.length, 1);
  schedule.setEnabled(false);
  assert.deepEqual(clock.waits(), []);
  assert.equal(disk.record.enabled, false);
  await clock.advance(3 * 24 * HOUR);
  assert.equal(github.requests.length, 1);
  schedule.setEnabled(true);
  assert.deepEqual(clock.waits(), [FIRST_CHECK_DELAY_MS]);
  await clock.advance(FIRST_CHECK_DELAY_MS);
  assert.equal(github.requests.length, 2);
});

test("a development run or another platform never schedules, and its switch cannot be turned on", async () => {
  const { clock, github, schedule, disk } = setup({ available: false });
  schedule.start();
  schedule.setEnabled(true);
  schedule.poke();
  await clock.advance(7 * 24 * HOUR);
  assert.deepEqual([github.requests, clock.waits(), disk.record], [[], [], null]);
  assert.deepEqual(schedule.state(), { available: false, on: true });
});

test("failures back off: the wait doubles from 6 hours up to a day, and a success resets it", async () => {
  assert.deepEqual([0, 1, 2, 3, 10].map((failures) => delayAfter(failures) / HOUR), [6, 12, 24, 24, 24]);
  const { clock, github, schedule, states, disk } = setup({ commits: [null, null, null, null, BUILT.commit] });
  schedule.start();
  await clock.advance(FIRST_CHECK_DELAY_MS);
  assert.deepEqual(clock.waits(), [12 * HOUR]);
  await clock.advance(12 * HOUR);
  assert.deepEqual(clock.waits(), [MAX_CHECK_DELAY_MS]);
  await clock.advance(MAX_CHECK_DELAY_MS);
  await clock.advance(MAX_CHECK_DELAY_MS);
  assert.equal(github.requests.length, 4);
  assert.equal(disk.record.failures, 4);
  assert.ok(states.every((state) => state.state !== "error" && state.state !== "checking"), "a quiet check shows no error or spinner");
  await clock.advance(MAX_CHECK_DELAY_MS);
  assert.equal(disk.record.failures, 0);
  assert.deepEqual(clock.waits(), [CHECK_INTERVAL_MS]);

  const relaunched = setup({ saved: { enabled: true, lastCheckAt: fakeClock().now() - HOUR, failures: 2 } });
  relaunched.schedule.start();
  assert.deepEqual(relaunched.clock.waits(), [23 * HOUR], "the back-off survives a restart");
});

test("one notice per release: the same version again stays quiet, a newer one is announced", async () => {
  const { clock, schedule, notices, states, disk } = setup({ commits: [NEXT, NEXT, LATER] });
  schedule.start();
  await clock.advance(FIRST_CHECK_DELAY_MS);
  assert.deepEqual(notices, [NEXT]);
  assert.equal(states.at(-1).state, "available", "Settings shows its badge from the same state");
  await clock.advance(CHECK_INTERVAL_MS);
  assert.deepEqual(notices, [NEXT]);
  await clock.advance(CHECK_INTERVAL_MS);
  assert.deepEqual(notices, [NEXT, LATER]);
  assert.equal(disk.record.notified, LATER);

  const relaunched = setup({ commits: [LATER], saved: disk.record, clock: fakeClock(clock.now() + CHECK_INTERVAL_MS) });
  relaunched.schedule.start();
  await relaunched.clock.advance(FIRST_CHECK_DELAY_MS);
  assert.equal(relaunched.github.requests.length, 1);
  assert.deepEqual(relaunched.notices, [], "a restart does not announce the same release again");
});

test("an unattended check never downloads, installs or restarts", async () => {
  const { clock, github, schedule, updater } = setup();
  schedule.start();
  await clock.advance(3 * 24 * HOUR);
  assert.ok(github.requests.length > 0);
  assert.ok(github.requests.every((url) => url === LATEST_RELEASE_API));
  assert.equal(updater.state().state, "available");
});

test("no check while one is under way or an install has begun", async () => {
  const clock = fakeClock();
  let release;
  const updater = { backgroundCheck: () => new Promise((resolve) => { release = resolve; }) };
  const calls = [];
  const schedule = createUpdateSchedule({
    available: true, updater: { backgroundCheck: () => { calls.push(1); return updater.backgroundCheck(); } },
    now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, read: () => null, write: () => {}, notify: () => {},
  });
  schedule.start();
  await clock.advance(FIRST_CHECK_DELAY_MS);
  schedule.poke();
  schedule.setEnabled(true);
  assert.deepEqual(clock.waits(), [], "nothing is armed while a check is out");
  await clock.advance(7 * 24 * HOUR);
  assert.equal(calls.length, 1);
  release({ outcome: "skipped", state: { state: "downloading" } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(clock.waits(), [FIRST_CHECK_DELAY_MS], "a skipped check is tried again soon, not counted");
});

test("a broken or unwritable record falls back to on, and a write failure keeps the record for this launch", () => {
  assert.deepEqual(parseScheduleRecord("nonsense"), { enabled: true, lastCheckAt: 0, failures: 0, notified: "" });
  assert.deepEqual(parseScheduleRecord({ enabled: false, lastCheckAt: -5, failures: 1e9, notified: "../../etc" }),
    { enabled: false, lastCheckAt: 0, failures: 16, notified: "" });
  const logged = [];
  const schedule = createUpdateSchedule({
    available: true, updater: {}, read: () => { throw new Error("EACCES"); }, write: () => { throw new Error("ENOSPC"); },
    notify: () => {}, log: (line) => logged.push(line),
  });
  schedule.setEnabled(false);
  assert.deepEqual(schedule.state(), { available: true, on: false });
  assert.match(logged[0], /ENOSPC/);
});

test("the switch is only for this computer's own page", async () => {
  const handlers = new Map();
  const guarded = [];
  const schedule = { state: () => ({ available: true, on: true }), setEnabled: (on) => guarded.push(on) };
  installUpdateScheduleIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    guard: (channel, handler) => (...args) => { guarded.push(channel); return handler(...args); },
    schedule,
  });
  assert.deepEqual([...handlers.keys()], ["updates:background", "updates:set-background"]);
  await handlers.get("updates:set-background")({}, "true");
  assert.deepEqual(guarded, ["updates:set-background", false], "only a real true turns it on");
});

test("the notice is one quiet notification whose click opens the update row", () => {
  const made = [];
  class Notification {
    static isSupported() { return true; }
    constructor(options) { this.options = options; this.handlers = {}; this.closed = false; made.push(this); }
    on(event, handler) { this.handlers[event] = handler; }
    show() { this.shown = true; }
    close() { this.closed = true; }
  }
  let opened = 0;
  assert.equal(showUpdateNotice({ Notification, title: "Openpals update available", body: "A new version is ready.", open: () => { opened += 1; } }), true);
  assert.deepEqual(made[0].options, { title: "Openpals update available", body: "A new version is ready.", silent: true });
  made[0].handlers.click();
  assert.equal(opened, 1);
  showUpdateNotice({ Notification, title: "t", body: "b", open: () => {} });
  assert.equal(made[0].closed, true, "a newer notice replaces the old one");
  assert.equal(showUpdateNotice({ Notification: { isSupported: () => false }, title: "t", body: "b", open: () => {} }), false);
});
