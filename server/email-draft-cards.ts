// Security invariant: a draft card sends only on a person's press, and only the draft id and account the server
// recorded from the bot's own Gmail call; a request body never names either.
import {
  addressList, EMAIL_DRAFT_BUSY, EMAIL_DRAFT_BUSY_STATE, EMAIL_DRAFT_STALE_MS, emailDraftText,
  type EmailDraftAction, type EmailDraftCardData, type EmailDraftEdits, type EmailDraftState,
} from "../shared/email-draft.ts";
import type { CardAnswerer } from "../shared/wire.ts";
import { parseMcpResponse } from "./connector-tools-list.ts";
import type { Message } from "./store.ts";

export const CREATE_DRAFT = "GMAIL_CREATE_EMAIL_DRAFT";
export const UPDATE_DRAFT = "GMAIL_UPDATE_DRAFT";
const SEND_DRAFT = "GMAIL_SEND_DRAFT";
const DELETE_DRAFT = "GMAIL_DELETE_DRAFT";
const MULTI_EXECUTE = "COMPOSIO_MULTI_EXECUTE_TOOL";

type Fields = Partial<Pick<EmailDraftCardData, "to" | "cc" | "bcc" | "subject" | "body" | "gmailThreadId" | "html">>;

/** A draft one Gmail call wrote, read from the bot's request and Gmail's answer. */
export interface DraftWrite {
  draftId: string;
  account?: string;
  update: boolean;
  fields: Fields;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const DRAFT_ID = /^[\w-]{1,200}$/;

function fieldsFrom(args: Record<string, unknown>): Fields {
  const first = text(args.recipient_email);
  const body = typeof args.body === "string" ? args.body : typeof args.message_body === "string" ? args.message_body : undefined;
  return {
    ...(first ? { to: [first, ...addressList(args.extra_recipients)] } : {}),
    ...(args.cc !== undefined ? { cc: addressList(args.cc) } : {}),
    ...(args.bcc !== undefined ? { bcc: addressList(args.bcc) } : {}),
    ...(typeof args.subject === "string" ? { subject: args.subject } : {}),
    ...(body !== undefined ? { body } : {}),
    ...(text(args.thread_id) ? { gmailThreadId: text(args.thread_id) } : {}),
    ...(args.is_html === true ? { html: true as const } : {}),
  };
}

/** Gmail's draft resource, as Composio returns it: `{ id, message: { threadId } }`, sometimes one level down. */
function draftIn(data: unknown): { id?: string; threadId?: string } {
  for (const candidate of [record(data), record(record(data)?.response_data), record(record(data)?.draft)]) {
    const id = text(candidate?.id) ?? text(candidate?.draft_id);
    if (id && DRAFT_ID.test(id)) return { id, threadId: text(record(candidate?.message)?.threadId) };
  }
  return {};
}

interface Item { slug: string; args: Record<string, unknown>; account?: string }

function draftItems(rpc: Record<string, unknown>): Item[] {
  const params = record(rpc.params);
  const name = params?.name;
  const args = record(params?.arguments);
  if (rpc.method !== "tools/call" || !args) return [];
  const items: Item[] = name === MULTI_EXECUTE
    ? (Array.isArray(args.tools) ? args.tools : [args]).flatMap((raw) => {
      const item = record(raw);
      const slug = item && [item.tool_slug, item.slug].find((value) => typeof value === "string");
      const account = text(item?.account);
      return typeof slug === "string" ? [{ slug, args: record(item!.arguments) ?? {}, ...(account ? { account } : {}) }] : [];
    })
    : typeof name === "string" ? [{ slug: name, args }] : [];
  return items.filter((item) => item.slug === CREATE_DRAFT || item.slug === UPDATE_DRAFT);
}

type Answer = { ok: true; data: unknown } | { ok: false; error: string };

/** Each call's own answer, in the order the calls were made. */
function answersFor(items: readonly Item[], frame: Record<string, unknown> | null): Answer[] {
  const failed = (error: string): Answer[] => items.map(() => ({ ok: false, error }));
  if (!frame) return failed("No answer.");
  const rpcError = record(frame.error)?.message;
  if (typeof rpcError === "string") return failed(rpcError);
  const result = record(frame.result);
  const content = result?.content;
  const part = Array.isArray(content) ? content.map(record).find((one) => typeof one?.text === "string") : undefined;
  if (result?.isError === true) return failed(String(part?.text ?? "The call failed."));
  let body: Record<string, unknown> | undefined;
  try { body = record(JSON.parse(String(part?.text ?? ""))); } catch { return failed("The answer was not JSON."); }
  if (!body) return failed("The answer was empty.");
  if (body.successful === false) return failed(String(body.error ?? "The call failed."));
  const results = record(body.data)?.results;
  if (!Array.isArray(results)) return items.map(() => ({ ok: true, data: body.data }));
  const seen = new Map<string, number>();
  return items.map((item) => {
    const nth = seen.get(item.slug) ?? 0;
    seen.set(item.slug, nth + 1);
    const response = record(results.map(record).filter((one) => one?.tool_slug === item.slug)[nth]?.response);
    if (!response) return { ok: false, error: `${item.slug} is missing from the answer.` };
    if (response.successful === false) return { ok: false, error: String(response.error ?? `${item.slug} failed.`) };
    return { ok: true, data: response.data };
  });
}

/** The drafts a relayed connector request created or changed. Anything it cannot read is left out. */
export function draftWritesIn(rpc: unknown, answer: string): DraftWrite[] {
  const request = record(rpc);
  if (!request) return [];
  const items = draftItems(request);
  if (!items.length) return [];
  let frame: Record<string, unknown> | null;
  try { frame = parseMcpResponse(answer, request.id); } catch { return []; }
  const answers = answersFor(items, frame);
  return items.flatMap((item, index) => {
    const answer = answers[index]!;
    if (!answer.ok) return [];
    const found = draftIn(answer.data);
    const draftId = found.id ?? (item.slug === UPDATE_DRAFT ? text(item.args.draft_id) : undefined);
    if (!draftId || !DRAFT_ID.test(draftId)) return [];
    const fields = fieldsFrom(item.args);
    if (found.threadId && !fields.gmailThreadId) fields.gmailThreadId = found.threadId;
    return [{ draftId, ...(item.account ? { account: item.account } : {}), update: item.slug === UPDATE_DRAFT, fields }];
  });
}

export interface DraftCardStore {
  messagesFor(threadId: string): Message[];
  appendMessage(threadId: string, message: Omit<Message, "id" | "at">): Message;
  patchMessage(threadId: string, messageId: string, patch: Partial<Message>): Message | null | undefined;
}

const cardRow = (message: Message, draftId: string): boolean => message.kind === "draft" && message.emailDraft?.draftId === draftId;
const withText = (card: EmailDraftCardData): Partial<Message> => ({ emailDraft: card, text: emailDraftText(card) });

/** Shows each draft as a card in the conversation, or brings an open card up to date with the bot's change. */
export function recordDraftWrites(
  store: DraftCardStore,
  threadId: string,
  writes: readonly DraftWrite[],
  from?: Message["from"],
): void {
  for (const write of writes) {
    const existing = store.messagesFor(threadId).findLast((message) => cardRow(message, write.draftId));
    if (existing?.emailDraft) {
      if (existing.emailDraft.state !== "open") continue;
      store.patchMessage(threadId, existing.id, withText({ ...existing.emailDraft, ...write.fields }));
      continue;
    }
    if (write.update && write.fields.body === undefined) continue;
    const card: EmailDraftCardData = {
      draftId: write.draftId, ...(write.account ? { account: write.account } : {}),
      to: [], cc: [], bcc: [], subject: "", body: "", ...write.fields, state: "open",
    };
    store.appendMessage(threadId, { role: "bot", kind: "draft", ...withText(card), ...(from ? { from } : {}) });
  }
}

export interface DraftPress {
  threadId: string;
  messageId: string;
  action: EmailDraftAction;
  edits?: EmailDraftEdits;
  /** Send although an earlier send may have gone out. */
  again?: boolean;
  by: CardAnswerer;
}

export type DraftPressResult = { status: number; body: { emailDraft: EmailDraftCardData } | { error: string; code?: string } };

export interface DraftActionDeps {
  store: Pick<DraftCardStore, "messagesFor" | "patchMessage">;
  /** Runs one Gmail tool and returns its data, or throws with Gmail's reason. */
  run(slug: string, args: Record<string, unknown>, account: string | undefined): Promise<unknown>;
  /** Why the bot that drafted this may not reach Gmail now, or null. */
  refusal(threadId: string, message: Message): string | null;
  decided(press: DraftPress, message: Message, card: EmailDraftCardData, tool: string): void;
  now?: () => number;
}

const DONE_STATE: Record<EmailDraftAction, EmailDraftState> = { send: "sent", save: "open", discard: "discarded" };

function changed(card: EmailDraftCardData, edits: EmailDraftEdits | undefined): edits is EmailDraftEdits {
  if (!edits) return false;
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((one, index) => one === b[index]);
  return !same(card.to, edits.to) || !same(card.cc, edits.cc) || card.subject !== edits.subject || card.body !== edits.body;
}

export function createDraftActions(deps: DraftActionDeps) {
  const now = deps.now ?? Date.now;
  const cardOf = (threadId: string, messageId: string) => {
    const message = deps.store.messagesFor(threadId).find((one) => one.id === messageId && one.kind === "draft");
    return message?.emailDraft ? { message, card: message.emailDraft } : null;
  };
  const patch = (press: DraftPress, card: EmailDraftCardData) => deps.store.patchMessage(press.threadId, press.messageId, withText(card));
  const fail = (status: number, error: string, code?: string): DraftPressResult => ({ status, body: { error, ...(code ? { code } : {}) } });

  async function press(press: DraftPress): Promise<DraftPressResult> {
    const found = cardOf(press.threadId, press.messageId);
    if (!found) return fail(404, "That draft is not in this conversation.");
    const { message } = found;
    let { card } = found;
    if (card.state === "sent") return fail(409, "This email was already sent.");
    if (card.state === "discarded") return fail(409, "This draft was discarded.");
    if (EMAIL_DRAFT_BUSY.has(card.state)) {
      const stale = now() - (card.stateAt ?? 0) > EMAIL_DRAFT_STALE_MS;
      if (!stale) return fail(409, "Still working on this draft.");
      if (card.state === "sending" && press.action === "send" && !press.again) {
        return fail(409, "Openpals stopped while sending this. Check Gmail's Sent folder before sending it again.", "uncertain");
      }
    }
    if (press.edits && card.html && press.edits.body !== card.body) return fail(400, "This email is formatted: change its text in Gmail.");
    const refusal = deps.refusal(press.threadId, message);
    if (refusal) return fail(403, refusal);

    // Written before Gmail is asked, so a second press or another device finds it busy.
    const { error: _cleared, ...open } = card;
    patch(press, { ...open, state: EMAIL_DRAFT_BUSY_STATE[press.action], stateAt: now() });
    try {
      if (press.action !== "discard" && changed(card, press.edits)) {
        const [first, ...rest] = press.edits.to;
        await deps.run(UPDATE_DRAFT, {
          user_id: "me", draft_id: card.draftId, recipient_email: first, extra_recipients: rest, cc: press.edits.cc, bcc: card.bcc,
          subject: press.edits.subject, body: press.edits.body, is_html: card.html === true,
          ...(card.gmailThreadId ? { thread_id: card.gmailThreadId } : {}),
        }, card.account);
        card = { ...card, ...press.edits };
        deps.decided(press, message, card, UPDATE_DRAFT);
      }
      if (press.action === "send") {
        await deps.run(SEND_DRAFT, { user_id: "me", draft_id: card.draftId }, card.account);
        deps.decided(press, message, card, SEND_DRAFT);
      } else if (press.action === "discard") {
        await deps.run(DELETE_DRAFT, { user_id: "me", draft_id: card.draftId }, card.account);
        deps.decided(press, message, card, DELETE_DRAFT);
      }
    } catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300) || "Gmail did not answer.";
      const { error: _old, stateAt: _at, ...rest } = card;
      patch(press, { ...rest, state: "open", error: reason });
      return fail(502, reason);
    }
    const { error: _old, ...rest } = card;
    const settled: EmailDraftCardData = press.action === "save"
      ? { ...rest, state: "open" }
      : { ...rest, state: DONE_STATE[press.action], stateAt: now(), by: press.by };
    if (press.action === "save") delete settled.stateAt;
    patch(press, settled);
    return { status: 200, body: { emailDraft: settled } };
  }

  return { press };
}

export type DraftActions = ReturnType<typeof createDraftActions>;

/** Runs one Gmail tool through the connected-apps session, the way a bot's own call runs. */
export function createGmailRunner(relay: (payload: unknown, transport: string | undefined, signal: AbortSignal) => Promise<{
  status: number; bytes: Uint8Array; transportSessionId?: string;
}>, timeoutMs = 60_000) {
  return async (slug: string, args: Record<string, unknown>, account: string | undefined): Promise<unknown> => {
    const signal = AbortSignal.timeout(timeoutMs);
    const init = await relay({
      jsonrpc: "2.0", id: "openpals-draft-init", method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "openpals-drafts", version: "1" } },
    }, undefined, signal);
    if (init.status !== 200) throw new Error(`Connected apps answered HTTP ${init.status}.`);
    await relay({ jsonrpc: "2.0", method: "notifications/initialized" }, init.transportSessionId, signal).catch(() => undefined);
    const id = "openpals-draft-call";
    const answer = await relay({
      jsonrpc: "2.0", id, method: "tools/call",
      params: { name: MULTI_EXECUTE, arguments: { tools: [{ tool_slug: slug, arguments: args, ...(account ? { account } : {}) }] } },
    }, init.transportSessionId, signal);
    if (answer.status !== 200) throw new Error(`Gmail answered HTTP ${answer.status}.`);
    const [result] = answersFor([{ slug, args }], parseMcpResponse(new TextDecoder().decode(answer.bytes), id));
    if (!result!.ok) throw new Error(result!.error.slice(0, 300));
    return result!.data;
  };
}
