import type { PeerAction } from "./peer-approval-key.ts";
import { peerName } from "./peer-roster.ts";

export type EscalationKind = "peer-approval" | "needs-input" | "raised";

export interface EscalationBot {
  id: string;
  name: string;
}

export interface Escalation {
  kind: EscalationKind;
  bot: EscalationBot;
  threadId: string;
  title?: string | null;
  room?: string | null;
  gate: string;
  reason: string;
}

export function escalationsSwitchedOn(cfg: { features?: { chiefEscalations?: boolean } }): boolean {
  return cfg.features?.chiefEscalations === true;
}

const fold = (text: string, max: number): string => {
  const line = text.replace(/```[\s\S]*?```/g, " ").replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

export const ESCALATION_HARD_LIMIT = 3;
export const ESCALATION_WINDOW_MS = 60 * 60_000;

export interface EscalationCount {
  count: number;
  muted: boolean;
}

export class EscalationLedger {
  private readonly at = new Map<string, number[]>();
  private readonly options: { now?: () => number; windowMs?: number; hardLimit?: number };

  constructor(options: { now?: () => number; windowMs?: number; hardLimit?: number } = {}) {
    this.options = options;
  }

  note(threadId: string): EscalationCount {
    const now = this.options.now?.() ?? Date.now();
    const windowMs = this.options.windowMs ?? ESCALATION_WINDOW_MS;
    const recent = (this.at.get(threadId) ?? []).filter((time) => now - time < windowMs);
    recent.push(now);
    this.at.set(threadId, recent);
    const count = recent.length;
    return { count, muted: count > (this.options.hardLimit ?? ESCALATION_HARD_LIMIT) };
  }
}

export function peerApprovalGate(action: PeerAction, targetName: string): string {
  const verb = action === "ask_bot" ? "contact" : action === "delegate_bot" ? "delegate to" : "post in";
  const named = action === "post_to_room" ? `the room “${peerName(targetName)}”` : `@${peerName(targetName)}`;
  return `its approval card to ${verb} ${named} is waiting on the person`;
}

export const NEEDS_INPUT_GATE = "its turn ended on a question the person has not answered";
export const RAISED_GATE = "it raised this flag itself";

function atGate(escalation: Escalation): string {
  const where = escalation.room ? `in the room "${escalation.room}"` : escalation.title ? `in its thread #${fold(escalation.title, 60)}` : "in its main conversation";
  return `${peerName(escalation.bot.name)}'s work ${where} is parked at a gate: ${escalation.gate}.`;
}

export function escalationChip(escalation: Escalation): string {
  return `Escalation: ${atGate(escalation)} "${fold(escalation.reason, 200)}"`;
}
