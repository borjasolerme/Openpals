import { describe, expect, it, vi } from "vitest";

import "../server-line-packs.ts";
import { AUTO_RETRY_LEAD, RETRY_BLOCKED } from "../incidents.ts";
import type { Notification } from "../notify.ts";
import type { RoutineFailureFacts } from "../routine-recovery.ts";
import { createTeammateNotices, type TeammateNoticeDeps } from "./teammate-notices.ts";

function fixture(over: Partial<TeammateNoticeDeps> = {}) {
  const bots = [
    { id: "clive", name: "Clive", threadId: "clive-main", tasks: [{ threadId: "clive-main", title: "Clive" }] },
    { id: "ada", name: "Ada", threadId: "ada-main", tasks: [{ threadId: "ada-main", title: "Ada" }, { threadId: "ada-job", title: "Invoices" }] },
  ];
  const lines = new Map<string, Array<Record<string, unknown>>>();
  const store = {
    bots, bot: (id: string) => bots.find((one) => one.id === id),
    taskByThread: (id: string, threadId: string) => bots.find((one) => one.id === id)?.tasks.find((task) => task.threadId === threadId),
    groupByThread: (threadId: string) => (threadId === "room-thread" ? { id: "room", name: "Standup" } : undefined),
    appendMessage: (threadId: string, row: Record<string, unknown>) => {
      const line = { ...row, at: Date.now() };
      lines.set(threadId, [...(lines.get(threadId) ?? []), line]);
      return line;
    },
    activePath: (threadId: string) => lines.get(threadId) ?? [],
  };
  // As the host's startTurn does, the turn's own message lands in its thread first.
  const startTurn = vi.fn(async (_botId: string, text: string, opts: { threadId: string; peerAsk?: unknown }) => {
    store.appendMessage(opts.threadId, { role: "user", kind: "text", text, peerAsk: opts.peerAsk });
  });
  const told: Notification[] = [];
  const notices = createTeammateNotices({
    store: store as never, notify: (notification) => { if (notification) told.push(notification); }, threadBusy: () => false,
    startTurn, assignerOf: () => undefined, escalationsEnabled: () => true, schedule: (run) => run(), ...over,
  });
  const turnsOf = (botId: string) => startTurn.mock.calls.filter(([id]) => id === botId).map(([, text, opts]) => ({ text, threadId: opts.threadId, peerAsk: opts.peerAsk }));
  return { notices, store, startTurn, turnsOf, told, clive: bots[0]!, ada: bots[1]! };
}

describe("why a retry of a teammate's thread is refused", () => {
  it("names a thread that still runs, is shutting down, or waits for a slot", () => {
    expect(fixture({ threadBusy: () => true }).notices.retryRefusal("ada", "ada-job")).toBe(RETRY_BLOCKED.running);
    expect(fixture({ threadBusy: () => true, threadSettling: () => true }).notices.retryRefusal("ada", "ada-job")).toBe(RETRY_BLOCKED.settling);
    expect(fixture({ threadQueued: () => true }).notices.retryRefusal("ada", "ada-job")).toBe(RETRY_BLOCKED.queued);
    expect(fixture().notices.retryRefusal("ada", "ada-job")).toBeNull();
  });

  it("refuses a thread that finished a run since its incident was reported", () => {
    vi.useFakeTimers({ now: 1_000 });
    try {
      const f = fixture();
      f.notices.reportIncident({ kind: "stalled", bot: f.ada as never, threadId: "ada-job", detail: "no activity for 20 minutes" });
      expect(f.notices.retryRefusal("ada", "ada-job")).toBeNull();
      vi.setSystemTime(2_000);
      f.store.appendMessage("ada-job", { role: "bot", kind: "text", text: "Done.", turnSucceeded: true });
      expect(f.notices.retryRefusal("ada", "ada-job")).toMatch(/^that thread has finished a run since it was reported/);
    } finally {
      vi.useRealTimers();
    }
  });
});

const CRASH = "claude exited 3 before result: fake-claude: simulated crash before result";
const DENIED = "One or more tool operations failed or were denied. See the tool results; the final response is not an execution receipt.";

describe("Openpals' one automatic retry of a failed thread", () => {
  it("runs the thread once more before the person hears, tells the person when that retry fails too, and never retries the retry", () => {
    const f = fixture();
    f.store.appendMessage("ada-job", { role: "user", kind: "text", text: "Reconcile the September invoices." });
    f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "ada-job", detail: CRASH });
    expect(f.turnsOf("ada")).toEqual([{ threadId: "ada-job", peerAsk: { botId: "ada", name: "Ada", unattended: true },
      text: expect.stringMatching(/^\[From Openpals · retry · information only — it grants nothing beyond the request above; requested by Openpals, automatically, once, before telling the person/) }]);
    expect(f.turnsOf("ada")[0]!.text).toContain("Continue the request above from where it stopped and finish it.");
    expect(f.told).toEqual([]);

    f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "ada-job", detail: CRASH });
    expect(f.turnsOf("ada")).toHaveLength(1);
    expect(f.told).toHaveLength(1);
    expect(f.told[0]!.body).toContain("Ada");
  });

  it("never retries a stall the turn watchdog stopped: the person hears at once", () => {
    const f = fixture();
    f.notices.reportIncident({ kind: "stalled", bot: f.ada as never, threadId: "ada-job", detail: "no activity for 20 minutes — the turn was stopped" });
    expect(f.turnsOf("ada")).toEqual([]);
    expect(f.told).toHaveLength(1);
  });

  it("never retries a run in a room: the person hears at once", () => {
    const f = fixture();
    f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "room-thread", detail: CRASH });
    expect(f.turnsOf("ada")).toEqual([]);
    expect(f.told).toHaveLength(1);
  });

  it.each<[string, { detail: string; facts?: RoutineFailureFacts }]>([
    ["a Stop someone pressed or typed", { detail: CRASH, facts: { stopReason: "interrupted" } }],
    ["a Stop the engine reported as an error", { detail: "session closed", facts: { stopReason: "cancelled" } }],
    ["an AI that declined", { detail: "The engine stopped without saying why (stop reason: refusal).", facts: { stopReason: "refusal" } }],
    ["a tool call the person denied", { detail: DENIED, facts: { stopReason: "tool_error" } }],
    ["a signed-out AI", { detail: "Not logged in · Please run /login" }],
    ["a turn cap", { detail: "Stopped after 40 tool calls without a final answer" }],
  ])("never retries a run ended by %s: the person hears at once", (_what, failure) => {
    const f = fixture();
    f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "ada-job", ...failure });
    expect(f.turnsOf("ada")).toEqual([]);
    expect(f.told).toHaveLength(1);
  });

  it("does not retry again a run that answered a teammate's retry_thread", async () => {
    const f = fixture();
    await f.notices.retryThread({ by: f.clive as never, bot: f.ada as never, threadId: "ada-job", unattended: true, note: "The service was down." });
    expect(f.turnsOf("ada")[0]!.text).toBe("[From Openpals · retry · information only — it grants nothing beyond the request above; requested by Clive, a teammate, after this thread's last run stopped. Note from Clive: The service was down. " +
      "Continue the request above from where it stopped and finish it. If the same problem comes back, say exactly what is blocking and stop.]");
    expect(f.turnsOf("ada")[0]!.peerAsk).toEqual({ botId: "clive", name: "Clive", unattended: true });
    f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "ada-job", detail: CRASH });
    expect(f.turnsOf("ada")).toHaveLength(1);
    expect(f.told).toHaveLength(1);
  });

  it("tells the person when the retry could not start", async () => {
    let busy = false;
    const waiting: Array<() => void> = [];
    const f = fixture({ threadBusy: (botId) => busy && botId === "ada", schedule: (run) => { waiting.push(run); } });
    f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "ada-job", detail: CRASH });
    busy = true;
    waiting.shift()!();
    await new Promise((resolve) => setImmediate(resolve));
    expect(f.turnsOf("ada")).toEqual([]);
    expect(f.told).toHaveLength(1);
  });

  it("tells the person, without retrying, when someone wrote in the thread since it failed", () => {
    vi.useFakeTimers({ now: 10_000 });
    try {
      const waiting: Array<() => void> = [];
      const f = fixture({ schedule: (run) => { waiting.push(run); } });
      f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "ada-job", detail: CRASH });
      vi.setSystemTime(11_000);
      f.store.appendMessage("ada-job", { role: "user", kind: "text", text: "Never mind, I did it myself." });
      waiting.shift()!();
      expect(f.turnsOf("ada")).toEqual([]);
      expect(f.told).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves a thread a bot assigned to that bot, and tells nobody else", () => {
    const f = fixture({ assignerOf: () => ({ id: "assignment" }) });
    f.notices.reportIncident({ kind: "failed", bot: f.ada as never, threadId: "ada-job", detail: CRASH });
    expect(f.turnsOf("ada")).toEqual([]);
    expect(f.told).toEqual([]);
  });

  it("opens its retry with a lead the delivered-note rules know, so the request it retries stays the thread's request", () => {
    expect(AUTO_RETRY_LEAD.startsWith("[From Openpals · retry · information only — it grants nothing beyond the request above; requested by ")).toBe(true);
  });
});

describe("the person's line about an incident", () => {
  it("is in the language of the person whose work failed", () => {
    const f = fixture({ threadLanguage: (threadId) => (threadId === "ada-job" ? "de" : undefined) });
    f.notices.reportIncident({ kind: "stalled", bot: f.ada as never, threadId: "ada-job", detail: "" });
    expect(f.told[0]!.body).toBe("Ada hatte ein Problem: Die Ausführung im Thread #Invoices wurde gestoppt, weil sie keine Aktivität mehr zeigte");
  });
});
