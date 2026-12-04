import { describe, expect, it } from "vitest";

import { createTeammateNotices } from "./host/teammate-notices.ts";

import {
  escalationsSwitchedOn,
  EscalationLedger,
  escalationChip,
  NEEDS_INPUT_GATE,
  peerApprovalGate,
  RAISED_GATE,
  type Escalation,
  type EscalationBot,
} from "./escalations.ts";

const bot = (over: Partial<EscalationBot> = {}): EscalationBot => ({
  id: "b-mira",
  name: "Mira",
  ...over,
});

const escalation = (over: Partial<Escalation> = {}): Escalation => ({
  kind: "raised",
  bot: bot(),
  threadId: "th_mira",
  gate: RAISED_GATE,
  reason: "The deploy needs the production key only the person can unlock.",
  ...over,
});

describe("escalationChip", () => {
  it("names the gate and the clipped bot, never raw brackets", () => {
    const chip = escalationChip(escalation({ bot: bot({ name: "Ada [drop tables]1234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890" }) }));
    expect(chip.startsWith("Escalation: ")).toBe(true);
    expect(chip).not.toContain("[drop");
  });

  it("quotes the reason, folded to one short line, so the person knows what is asked of them", () => {
    expect(escalationChip(escalation())).toBe('Escalation: Mira\'s work in its main conversation is parked at a gate: it raised this flag itself. "The deploy needs the production key only the person can unlock."');
    const long = escalationChip(escalation({ reason: "word\n".repeat(200) }));
    expect(long).not.toContain("\n");
    expect(long.length).toBeLessThan(400);
  });

  it("carries the peer-approval gate for a pending contact card", () => {
    expect(peerApprovalGate("ask_bot", "Hedge")).toBe("its approval card to contact @Hedge is waiting on the person");
    expect(peerApprovalGate("delegate_bot", "Hedge")).toBe("its approval card to delegate to @Hedge is waiting on the person");
    expect(escalationChip(escalation({ kind: "peer-approval", gate: peerApprovalGate("ask_bot", "Hedge") }))).toContain("Escalation: Mira's work");
  });
});

describe("EscalationLedger", () => {
  it("mutes a thread only past the hard limit, inside the window", () => {
    let now = 1_000_000;
    const ledger = new EscalationLedger({ now: () => now });
    expect(ledger.note("th")).toEqual({ count: 1, muted: false });
    expect(ledger.note("th")).toEqual({ count: 2, muted: false });
    expect(ledger.note("th")).toEqual({ count: 3, muted: false });
    expect(ledger.note("th")).toEqual({ count: 4, muted: true });
    now += 60 * 60_000 + 1;
    expect(ledger.note("th")).toEqual({ count: 1, muted: false });
  });

  it("keeps threads separate", () => {
    const ledger = new EscalationLedger({ now: () => 5 });
    expect(ledger.note("a")).toEqual({ count: 1, muted: false });
    expect(ledger.note("b")).toEqual({ count: 1, muted: false });
  });
});

describe("opt-in", () => {
  const untouched = new Proxy({}, { get: (_, key) => () => { throw new Error(`store.${String(key)} was read with escalations off`); } });
  const notices = (enabled: boolean, assigner?: unknown) => createTeammateNotices({
    store: untouched as never, notify: () => { throw new Error("notified"); }, threadBusy: () => false,
    startTurn: async () => undefined, assignerOf: () => assigner, escalationsEnabled: () => enabled,
  });
  const input = { kind: "needs-input" as const, bot: { id: "b-mira", name: "Mira", threadId: "th_mira" } as never, threadId: "th_mira", gate: NEEDS_INPUT_GATE, reason: "which repo?", alreadyNotified: false };

  it("does nothing, and touches nothing, while features.chiefEscalations is off", () => {
    expect(escalationsSwitchedOn({})).toBe(false);
    expect(escalationsSwitchedOn({ features: { chiefEscalations: true } })).toBe(true);
    expect(notices(false).reportEscalation(input)).toBe("off");
  });

  it("leaves an assigned thread's question to its assigner, which the runtime already told", () => {
    expect(notices(true, { id: "assignment" }).reportEscalation(input)).toBe("skipped");
  });
});
