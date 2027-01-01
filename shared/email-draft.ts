/**
 * An email a bot drafted in the person's Gmail, shown in the chat as a card they can send, change or throw away.
 * Openpals sends it only when the person presses Send on the card.
 */
import type { CardAnswerer } from "./wire.ts";

export const EMAIL_DRAFT_LIMITS = {
  addresses: 50,
  address: 320,
  subject: 998,
  body: 100_000,
} as const;

/** open: waiting for the person. sending, saving, discarding: their press is running.
 * sent, discarded and gone are final; gone: Gmail no longer has the draft, because it was sent or deleted there. */
export type EmailDraftState = "open" | "saving" | "sending" | "sent" | "discarding" | "discarded" | "gone";

/** The `emailDraft` of a "draft" row. */
export interface EmailDraftCardData {
  /** Gmail's draft id, not a message id. */
  draftId: string;
  /** The connected account the draft was written in, when the bot named one. */
  account?: string;
  /** The bot's own MCP server the draft was written through; absent for Openpals's connected apps. */
  server?: string;
  /** The Gmail conversation the draft is in; Gmail gives a new email one of its own too. */
  gmailThreadId?: string;
  /** The bot wrote it as a reply in an existing conversation. */
  reply?: true;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  /** The body is HTML. */
  html?: true;
  state: EmailDraftState;
  /** When the current press started (sending, saving, discarding) or ended (sent, discarded). */
  stateAt?: number;
  /** Who sent or discarded it. */
  by?: CardAnswerer;
  /** Why the last press failed, in Gmail's or Openpals's words. */
  error?: string;
}

/** The email a draft answers (`GET /api/threads/<thread>/messages/<message>/draft/answers`). */
export interface AnsweredEmail {
  from: string;
  /** Absent when Gmail gave no date. */
  at?: number;
  /** Its text, or its HTML when it has no plain text. */
  text: string;
}

/** Cards from before `reply` was recorded are told apart by their subject. */
export function isReplyDraft(card: Pick<EmailDraftCardData, "gmailThreadId" | "reply" | "subject">): boolean {
  return Boolean(card.gmailThreadId) && (card.reply === true || /^\s*re\s*:/i.test(card.subject));
}

export type EmailDraftAction = "send" | "save" | "discard";

/** What the person may change before sending. */
export interface EmailDraftEdits {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
}

const ADDRESS = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/** A bare address, or the address inside "Name <address>". */
export function emailAddressOf(entry: string): string | null {
  const inside = /<([^<>]+)>\s*$/.exec(entry)?.[1] ?? entry;
  const address = inside.trim();
  return address.length <= EMAIL_DRAFT_LIMITS.address && ADDRESS.test(address) ? address : null;
}

/** Recipients typed or stored as a list or as one comma- or semicolon-separated line. */
export function addressList(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,;\n]/) : [];
  return items
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, EMAIL_DRAFT_LIMITS.addresses);
}

export type ParsedDraftEdits = { ok: true; value: EmailDraftEdits } | { ok: false; error: string };

export function parseDraftEdits(value: unknown): ParsedDraftEdits {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "edits must be an object." };
  const raw = value as Record<string, unknown>;
  if (typeof raw.subject !== "string" || typeof raw.body !== "string") return { ok: false, error: "subject and body must be text." };
  if (raw.subject.length > EMAIL_DRAFT_LIMITS.subject || raw.body.length > EMAIL_DRAFT_LIMITS.body) return { ok: false, error: "The email is too long." };
  const to = addressList(raw.to);
  const cc = addressList(raw.cc);
  if (!to.length) return { ok: false, error: "Add who the email goes to." };
  const wrong = [...to, ...cc].find((entry) => !emailAddressOf(entry));
  if (wrong !== undefined) return { ok: false, error: `"${wrong.slice(0, 80)}" is not an email address.` };
  return { ok: true, value: { to, cc, subject: raw.subject.replace(/[\r\n]+/g, " ").trim(), body: raw.body } };
}

/** The readable line for clients that do not draw the card, and for the sidebar. */
export function emailDraftText(card: Pick<EmailDraftCardData, "to" | "subject" | "state">): string {
  const to = card.to.length ? card.to.join(", ") : "no recipient yet";
  const subject = card.subject.trim() || "(no subject)";
  const prefix = card.state === "sent" ? "Sent email" : card.state === "discarded" ? "Discarded draft" : card.state === "gone" ? "Draft sent or deleted in Gmail" : "Draft email";
  return `${prefix} to ${to}: ${subject}`;
}

export const EMAIL_DRAFT_BUSY_STATE: Record<EmailDraftAction, EmailDraftState> = { send: "sending", save: "saving", discard: "discarding" };
export const EMAIL_DRAFT_BUSY: ReadonlySet<EmailDraftState> = new Set(Object.values(EMAIL_DRAFT_BUSY_STATE));
/** A press older than this was left behind by a server that stopped mid-press. */
export const EMAIL_DRAFT_STALE_MS = 2 * 60_000;
