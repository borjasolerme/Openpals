import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { AppEventTriggerType } from "../shared/app-events.ts";
import { APP_EVENT_RATE, APP_EVENT_SUMMARY_CHARS, appEventScheduleIn, createAppEventRoutines, summarizeEventPayload } from "./app-event-routines.ts";
import type { StreamState, TriggerEvent, TriggerStreamDeps } from "./composio-realtime.ts";
import type { ComposioTriggerApi } from "./composio-triggers.ts";
import { RoutineManager, type RoutineInput } from "./routines.ts";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "openpals-app-events-"));
  dirs.push(dir);
  return dir;
}

class FakeComposio implements ComposioTriggerApi {
  calls: string[] = [];
  next = 1;
  failUpsert: string | null = null;
  async listTypes(): Promise<AppEventTriggerType[]> { return []; }
  async upsert(input: { slug: string; accountId?: string; config: Record<string, unknown> }) {
    this.calls.push(`upsert ${input.slug} ${input.accountId ?? "-"} ${JSON.stringify(input.config)}`);
    if (this.failUpsert) throw new Error(this.failUpsert);
    return { triggerId: `ti_${this.next++}` };
  }
  async setEnabled(id: string, enabled: boolean) { this.calls.push(`${enabled ? "enable" : "disable"} ${id}`); }
  async remove(id: string) { this.calls.push(`delete ${id}`); }
  async realtimeCredentials() { return { projectId: "pr_1", pusherKey: "abc", pusherCluster: "mt1" }; }
  async authorizeChannel() { return "abc:sig"; }
}

function harness(options: { dir?: string; api?: FakeComposio | null } = {}) {
  const dir = options.dir ?? tempDir();
  let now = Date.UTC(2026, 11, 1, 9);
  const api = options.api === undefined ? new FakeComposio() : options.api;
  const streams: Array<{ deps: TriggerStreamDeps; running: boolean }> = [];
  let events: ReturnType<typeof createAppEventRoutines>;
  const routines = new RoutineManager({
    file: join(dir, "routines.json"),
    now: () => now,
    emit: (payload) => { if (payload.kind === "routine" || payload.kind === "routine.deleted") events?.routinesChanged(); },
    botState: () => "ready",
    createTask: () => ({ threadId: "thread-1" }),
    startTurn: async () => {},
  });
  events = createAppEventRoutines({
    file: join(dir, "app-event-triggers.json"),
    now: () => now,
    api: () => api,
    routines: () => routines.listRoutines(),
    noteTrouble: (id, trouble) => routines.noteEventTrouble(id, trouble),
    enqueue: (input) => routines.enqueueWebhook(input),
    pendingRuns: (id) => routines.activeWebhookRunCount(id),
    pause: (id) => { routines.update(id, { enabled: false }); },
    stream: (deps) => {
      const entry = { deps, running: false };
      streams.push(entry);
      return { start: () => { entry.running = true; }, stop: () => { entry.running = false; }, state: (): StreamState => (entry.running ? "listening" : "stopped") };
    },
  });
  const deliver = (event: Partial<TriggerEvent> & { payload: unknown }) =>
    events.receive({ triggerId: "ti_1", triggerSlug: "GITHUB_PULL_REQUEST_EVENT", eventId: "ev_1", ...event });
  return { dir, api: api!, routines, events, streams, deliver, advance: (ms: number) => { now += ms; } };
}

const prRoutine = (overrides: Partial<RoutineInput> = {}): RoutineInput => ({
  name: "Review merged PRs",
  prompt: "Summarize the pull request for the team",
  botId: "bot-1",
  schedule: { type: "app_event", toolkit: "github", trigger: "GITHUB_PULL_REQUEST_EVENT", eventName: "Pull request event", config: { owner: "acme", repo: "web" } },
  ...overrides,
});

describe("app-event routines", () => {
  it("creates, pauses, resumes and deletes the Composio trigger with the routine", async () => {
    const h = harness();
    const routine = h.routines.create(prRoutine());
    expect(routine.nextRunAt).toBeNull();
    await h.events.sync();
    expect(h.api.calls).toEqual(['upsert GITHUB_PULL_REQUEST_EVENT - {"owner":"acme","repo":"web"}', "enable ti_1"]);
    expect(h.events.bindings()).toEqual([expect.objectContaining({ routineId: routine.id, triggerId: "ti_1", enabled: true })]);
    expect(h.streams.at(-1)?.running).toBe(true);

    h.routines.update(routine.id, { enabled: false });
    await h.events.sync();
    expect(h.api.calls.at(-1)).toBe("disable ti_1");
    expect(h.streams.at(-1)?.running).toBe(false);

    h.routines.update(routine.id, { enabled: true });
    await h.events.sync();
    expect(h.api.calls.at(-1)).toBe("enable ti_1");

    h.routines.update(routine.id, { schedule: { ...prRoutine().schedule, config: { owner: "acme", repo: "api" } } as RoutineInput["schedule"] });
    await h.events.sync();
    expect(h.api.calls.slice(-3)).toEqual(["delete ti_1", 'upsert GITHUB_PULL_REQUEST_EVENT - {"owner":"acme","repo":"api"}', "enable ti_2"]);

    h.routines.remove(routine.id);
    await h.events.sync();
    expect(h.api.calls.at(-1)).toBe("delete ti_2");
    expect(h.events.bindings()).toEqual([]);
    expect(JSON.parse(readFileSync(join(h.dir, "app-event-triggers.json"), "utf8")).bindings).toEqual([]);
  });

  it("creates nothing for a routine that arrives paused, as an import does", async () => {
    const h = harness();
    h.routines.create(prRoutine({ enabled: false }));
    await h.events.sync();
    expect(h.api.calls).toEqual([]);
  });

  it("keeps one shared Composio trigger alive while another routine still uses it", async () => {
    const h = harness();
    h.api.upsert = async () => ({ triggerId: "ti_same" });
    const first = h.routines.create(prRoutine());
    const second = h.routines.create(prRoutine({ name: "Second" }));
    await h.events.sync();
    h.routines.remove(first.id);
    await h.events.sync();
    expect(h.api.calls.filter((call) => call.startsWith("delete"))).toEqual([]);
    expect(h.deliver({ triggerId: "ti_same", payload: { title: "x" } })).toEqual(["queued"]);
    h.routines.remove(second.id);
    await h.events.sync();
    expect(h.api.calls.at(-1)).toBe("delete ti_same");
  });

  it("shows why a trigger could not be set up, and clears it once it can", async () => {
    const h = harness();
    h.api.failUpsert = "Missing required field: repo (token ghp_abcdefghijklmnopqrstuvwxyz0123456789)";
    const routine = h.routines.create(prRoutine());
    await h.events.sync();
    const trouble = h.routines.listRoutines()[0]!.eventTrouble!;
    expect(trouble).toContain("Missing required field: repo");
    expect(trouble).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz0123456789");
    h.api.failUpsert = null;
    await h.events.sync();
    expect(h.routines.listRoutines().find((candidate) => candidate.id === routine.id)?.eventTrouble).toBeUndefined();
  });

  it("asks for a Composio key while none is set", async () => {
    const h = harness({ api: null });
    h.routines.create(prRoutine());
    await h.events.sync();
    expect(h.routines.listRoutines()[0]!.eventTrouble).toMatch(/Composio API key/);
    expect(h.streams).toEqual([]);
  });

  it("runs the routine's bot with the instruction and a redacted, size-capped event summary", async () => {
    const h = harness();
    const routine = h.routines.create(prRoutine());
    await h.events.sync();
    const outcome = h.deliver({
      payload: { action: "closed", title: "Ship it", token: "plain-secret-value", body: `key sk-ant-${"a".repeat(30)}`, html_url: "https://github.com/acme/web/pull/7", avatar_url: "https://x", notes: "y".repeat(20_000) },
    });
    expect(outcome).toEqual(["queued"]);
    const run = h.routines.listRuns()[0]!;
    expect(run).toMatchObject({ routineId: routine.id, triggerSource: "webhook", eventSource: "app", deliveryId: "app:ev_1", status: "queued", botId: "bot-1" });
    expect(run.prompt).toContain("[USER-CONFIGURED WEBHOOK INSTRUCTIONS]\nSummarize the pull request for the team");
    expect(run.prompt).toContain("[UNTRUSTED WEBHOOK EVENT DATA]");
    expect(run.prompt).toContain("Event: Pull request event");
    expect(run.prompt).toContain("Ship it");
    expect(run.prompt).toContain("https://github.com/acme/web/pull/7");
    expect(run.prompt).not.toContain("plain-secret-value");
    expect(run.prompt).not.toContain("sk-ant-");
    expect(run.prompt).not.toContain("avatar_url");
    expect(run.prompt!.length).toBeLessThan(APP_EVENT_SUMMARY_CHARS + 1_500);
  });

  it("runs once per event however often Composio delivers it, across a restart", async () => {
    const h = harness();
    h.routines.create(prRoutine());
    await h.events.sync();
    expect(h.deliver({ payload: { n: 1 } })).toEqual(["queued"]);
    expect(h.deliver({ payload: { n: 1 } })).toEqual(["duplicate"]);
    const restarted = harness({ dir: h.dir, api: h.api });
    await restarted.events.sync();
    restarted.deliver({ payload: { n: 1 } });
    expect(restarted.routines.listRuns()).toHaveLength(1);
  });

  it("skips events that do not mention the routine's words, and events for triggers it does not own", async () => {
    const h = harness();
    h.routines.create(prRoutine({ schedule: { ...prRoutine().schedule, match: "URGENT" } as RoutineInput["schedule"] }));
    await h.events.sync();
    expect(h.deliver({ eventId: "a", payload: { title: "routine cleanup" } })).toEqual(["filtered"]);
    expect(h.deliver({ eventId: "b", payload: { title: "Urgent: prod down" } })).toEqual(["queued"]);
    expect(h.deliver({ triggerId: "ti_other", eventId: "c", payload: {} })).toEqual(["unknown"]);
    expect(h.routines.listRuns()).toHaveLength(1);
  });

  it("rate-limits a runaway trigger and turns its routine off", async () => {
    const h = harness();
    const routine = h.routines.create(prRoutine());
    await h.events.sync();
    const outcomes = Array.from({ length: APP_EVENT_RATE.pending + 2 }, (_, index) => h.deliver({ eventId: `burst-${index}`, payload: { index } })[0]);
    expect(outcomes.filter((outcome) => outcome === "queued")).toHaveLength(APP_EVENT_RATE.pending);
    expect(outcomes.at(-1)).toBe("rate-limited");
    for (let index = 0; index < APP_EVENT_RATE.runawaySkips; index += 1) h.deliver({ eventId: `flood-${index}`, payload: { index } });
    const paused = h.routines.listRoutines().find((candidate) => candidate.id === routine.id)!;
    expect(paused.enabled).toBe(false);
    await h.events.sync();
    expect(h.routines.listRoutines()[0]!.eventTrouble).toMatch(/Paused: github sent more events/);
    expect(h.api.calls.at(-1)).toBe("disable ti_1");
  });

  it("loads a routines file written before app events, and keeps an unreadable event schedule on disk", () => {
    const dir = tempDir();
    const at = Date.UTC(2026, 0, 1);
    const old = { id: "old-1", name: "Morning", prompt: "Hi", target: "bot", botId: "bot-1", runOn: "maus", enabled: true, schedule: { type: "daily", time: "09:00", weekdays: [1, 2, 3, 4, 5] }, durationMinutes: 30, nextRunAt: null, createdAt: at, updatedAt: at };
    const broken = { ...old, id: "broken-1", schedule: { type: "app_event", toolkit: "github" } };
    writeFileSync(join(dir, "routines.json"), JSON.stringify({ version: 1, routines: [old, broken], runs: [] }));
    const h = harness({ dir });
    expect(h.routines.listRoutines().map((routine) => routine.id)).toEqual(["old-1"]);
    h.routines.create(prRoutine());
    const saved = JSON.parse(readFileSync(join(dir, "routines.json"), "utf8"));
    expect(saved.routines.map((routine: { id: string }) => routine.id)).toContain("broken-1");
    expect(saved.routines.find((routine: { schedule: { type: string } }) => routine.schedule.type === "app_event" && routine.schedule).schedule).toMatchObject({ toolkit: "github", trigger: "GITHUB_PULL_REQUEST_EVENT" });
  });

  it("refuses options an event routine cannot use, and secret-looking filters", () => {
    const h = harness();
    expect(() => h.routines.create(prRoutine({ runOnStartup: true }))).toThrow(/no run at startup/);
    expect(() => h.routines.create(prRoutine({ schedule: { ...prRoutine().schedule, config: { api_token: "x" } } as RoutineInput["schedule"] }))).toThrow(/never stores/);
  });

  it("knows which bodies make or keep an event routine", () => {
    expect(appEventScheduleIn({ schedule: { type: "app_event" } })).toBe(true);
    expect(appEventScheduleIn({ prompt: "x" }, { schedule: { type: "app_event", toolkit: "github", trigger: "X_Y_Z" } })).toBe(true);
    expect(appEventScheduleIn({ schedule: { type: "daily" } })).toBe(false);
  });

  it("summarizes nested payloads compactly", () => {
    const summary = summarizeEventPayload({ list: Array.from({ length: 30 }, (_, index) => index), deep: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } }, password: "hunter2" });
    expect(summary).toContain("…10 more");
    expect(summary).not.toContain("hunter2");
    expect(summarizeEventPayload("x".repeat(10_000), 100)).toMatch(/\[Event truncated by Openpals\]$/);
  });
});
