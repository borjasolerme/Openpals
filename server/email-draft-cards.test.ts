import { describe, expect, it } from "vitest";
import { isReplyDraft, type EmailDraftCardData } from "../shared/email-draft.ts";
import {
  createDraftActions, createServerGmailRunner, draftWritesFrom, gmailReason, draftWritesIn, recordDraftWrites, type DraftCardStore, type DraftServer,
} from "./email-draft-cards.ts";
import type { Message } from "./store.ts";

const multi = (tools: unknown[], id: unknown = 7) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "COMPOSIO_MULTI_EXECUTE_TOOL", arguments: { tools } } });
const answer = (id: unknown, body: unknown) => JSON.stringify({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(body) }] } });
const results = (...items: unknown[]) => ({ successful: true, data: { results: items } });
const created = (id: string, threadId = "t-1") => ({ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", response: { successful: true, data: { id, message: { id: "m-1", threadId } } } });

const draftArgs = { user_id: "me", recipient_email: "Ada <ada@example.com>", extra_recipients: ["bo@example.com"], subject: "Re: Plans", body: "Sounds good.", thread_id: "t-1" };

describe("draftWritesIn", () => {
  it("reads the draft id from Gmail's answer and the content from the request", () => {
    const writes = draftWritesIn(multi([{ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: draftArgs, account: "ca_1" }]), answer(7, results(created("r-42"))));
    expect(writes).toEqual([{
      draftId: "r-42", account: "ca_1", update: false,
      fields: { to: ["Ada <ada@example.com>", "bo@example.com"], subject: "Re: Plans", body: "Sounds good.", gmailThreadId: "t-1", reply: true },
    }]);
  });

  it("calls a draft a reply only when the bot put it in a conversation, though Gmail gives every draft one", () => {
    const { thread_id: _none, ...fresh } = draftArgs;
    const [write] = draftWritesIn(multi([{ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: { ...fresh, subject: "Plans" } }]), answer(7, results(created("r-43", "t-new"))));
    expect(write!.fields).toMatchObject({ gmailThreadId: "t-new", subject: "Plans" });
    expect(isReplyDraft(write!.fields as EmailDraftCardData)).toBe(false);
    expect(isReplyDraft({ gmailThreadId: "t-old", subject: "RE: Plans" })).toBe(true);
    expect(isReplyDraft({ subject: "Re: Plans" })).toBe(false);
  });

  it("pairs repeated calls of one tool with their own answers, and leaves out a failed one", () => {
    const failed = { tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", response: { successful: false, error: "quota" } };
    const writes = draftWritesIn(multi([
      { tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: { ...draftArgs, subject: "one" } },
      { tool_slug: "GMAIL_FETCH_EMAILS", arguments: {} },
      { tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: { ...draftArgs, subject: "two" } },
    ]), answer(7, results(failed, { tool_slug: "GMAIL_FETCH_EMAILS", response: { successful: true, data: {} } }, created("r-2"))));
    expect(writes.map((write) => [write.draftId, write.fields.subject])).toEqual([["r-2", "two"]]);
  });

  it("reads an update's draft id from its arguments when the answer does not repeat it", () => {
    const update = { tool_slug: "GMAIL_UPDATE_DRAFT", response: { successful: true, data: { response_data: {} } } };
    const writes = draftWritesIn(multi([{ tool_slug: "GMAIL_UPDATE_DRAFT", arguments: { draft_id: "r-9", body: "Better." } }]), answer(7, results(update)));
    expect(writes).toEqual([{ draftId: "r-9", update: true, fields: { body: "Better." } }]);
  });

  it("reads a streamed answer and a direct tool call", () => {
    const rpc = { jsonrpc: "2.0", id: "x", method: "tools/call", params: { name: "GMAIL_CREATE_EMAIL_DRAFT", arguments: draftArgs } };
    const body = { successful: true, data: { response_data: { id: "r-sse", message: { threadId: "t-1" } } } };
    const streamed = `event: message\ndata: ${answer("x", body)}\n\n`;
    expect(draftWritesIn(rpc, streamed).map((write) => write.draftId)).toEqual(["r-sse"]);
  });

  it("ignores other tools, other ids and answers it cannot read", () => {
    expect(draftWritesIn(multi([{ tool_slug: "GMAIL_SEND_EMAIL", arguments: {} }]), answer(7, results()))).toEqual([]);
    expect(draftWritesIn(multi([{ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: draftArgs }]), answer(8, results(created("r-1"))))).toEqual([]);
    expect(draftWritesIn(multi([{ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: draftArgs }]), "not json")).toEqual([]);
    expect(draftWritesIn(multi([{ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: draftArgs }]), answer(7, results(created("bad id!"))))).toEqual([]);
  });
});

function memoryStore(): DraftCardStore & { rows: Message[] } {
  const rows: Message[] = [];
  return {
    rows,
    messagesFor: () => rows,
    appendMessage: (_threadId, message) => {
      const full = { ...message, id: `m${rows.length + 1}`, at: 1 } as Message;
      rows.push(full);
      return full;
    },
    patchMessage: (_threadId, id, patch) => {
      const index = rows.findIndex((row) => row.id === id);
      if (index < 0) return null;
      rows[index] = { ...rows[index]!, ...patch };
      return rows[index];
    },
  };
}

describe("recordDraftWrites", () => {
  it("shows a new draft once and keeps an open card in step with the bot's changes", () => {
    const store = memoryStore();
    recordDraftWrites(store, "th", [{ draftId: "r-1", update: false, fields: { to: ["ada@example.com"], subject: "Hi", body: "One" } }]);
    recordDraftWrites(store, "th", [{ draftId: "r-1", update: true, fields: { body: "Two" } }]);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({ kind: "draft", role: "bot", text: "Draft email to ada@example.com: Hi" });
    expect(store.rows[0]!.emailDraft).toMatchObject({ draftId: "r-1", to: ["ada@example.com"], subject: "Hi", body: "Two", state: "open", cc: [], bcc: [] });
  });

  it("leaves a sent card alone and needs a body to show an update it never saw created", () => {
    const store = memoryStore();
    recordDraftWrites(store, "th", [{ draftId: "r-1", update: false, fields: { to: ["ada@example.com"], subject: "Hi", body: "One" } }]);
    store.rows[0]!.emailDraft!.state = "sent";
    recordDraftWrites(store, "th", [{ draftId: "r-1", update: true, fields: { body: "Two" } }, { draftId: "r-2", update: true, fields: { subject: "x" } }]);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]!.emailDraft!.body).toBe("One");
  });

  it("names the bot on a card in a room", () => {
    const store = memoryStore();
    const from = { botId: "b1", name: "Scout", color: "blue" as const };
    recordDraftWrites(store, "room", [{ draftId: "r-1", update: false, fields: { to: ["ada@example.com"], body: "x" } }], { from: from as Message["from"] });
    expect(store.rows[0]!.from).toEqual(from);
  });

  it("keeps the person's own MCP server a draft was written through on its card", () => {
    const store = memoryStore();
    const ids = recordDraftWrites(store, "th", [{ draftId: "r-1", update: false, fields: { to: ["ada@example.com"], body: "x" } }], { server: "composio-personal" });
    expect(ids).toEqual([store.rows[0]!.id]);
    expect(store.rows[0]!.emailDraft).toMatchObject({ draftId: "r-1", server: "composio-personal", state: "open" });
  });
});

describe("draftWritesFrom", () => {
  const text = (body: unknown) => ({ content: [{ type: "text", text: JSON.stringify(body) }] });

  it("reads a draft from a tool result as an MCP server returns it, through multi-execute or the tool itself", () => {
    const viaMulti = draftWritesFrom("COMPOSIO_MULTI_EXECUTE_TOOL", { tools: [{ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: draftArgs }] },
      { result: text(results(created("r-9"))) });
    expect(viaMulti.map((write) => write.draftId)).toEqual(["r-9"]);
    const direct = draftWritesFrom("GMAIL_CREATE_EMAIL_DRAFT", draftArgs, { result: text({ successful: true, data: { id: "r-10" } }) });
    expect(direct).toMatchObject([{ draftId: "r-10", update: false, fields: { subject: "Re: Plans" } }]);
    expect(draftWritesFrom("GMAIL_FETCH_EMAILS", {}, { result: text({ successful: true, data: { id: "r-11" } }) })).toEqual([]);
    expect(draftWritesFrom("GMAIL_CREATE_EMAIL_DRAFT", draftArgs, { result: { ...text({ data: { id: "r-12" } }), isError: true } })).toEqual([]);
  });
});

describe("createServerGmailRunner", () => {
  const ok = { content: [{ type: "text", text: JSON.stringify({ successful: true, data: { sent: true } }) }] };
  const at = { threadId: "th", message: { id: "d1", role: "bot", kind: "draft", at: 1, text: "" } as Message };
  const card = { draftId: "r-1", account: "ca_1", server: "composio-personal", to: [], cc: [], bcc: [], subject: "", body: "", state: "open" } as EmailDraftCardData;
  const server = (tools: string[], answer: unknown = ok) => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const reached: DraftServer = { has: (tool) => tools.includes(tool), call: async (tool, args) => { calls.push([tool, args]); return answer; } };
    return { calls, run: createServerGmailRunner(async () => reached) };
  };

  it("calls the Gmail tool itself when the server lists it, else through multi-execute with the draft's account", async () => {
    const own = server(["GMAIL_SEND_DRAFT", "COMPOSIO_MULTI_EXECUTE_TOOL"]);
    expect(await own.run("GMAIL_SEND_DRAFT", { draft_id: "r-1" }, card, at)).toEqual({ sent: true });
    expect(own.calls).toEqual([["GMAIL_SEND_DRAFT", { draft_id: "r-1" }]]);
    const router = server(["COMPOSIO_MULTI_EXECUTE_TOOL"]);
    await router.run("GMAIL_SEND_DRAFT", { draft_id: "r-1" }, card, at);
    expect(router.calls).toEqual([["COMPOSIO_MULTI_EXECUTE_TOOL", { tools: [{ tool_slug: "GMAIL_SEND_DRAFT", arguments: { draft_id: "r-1" }, account: "ca_1" }] }]]);
  });

  it("throws with the server's reason, or when the server has no way to reach the tool", async () => {
    await expect(server([]).run("GMAIL_SEND_DRAFT", {}, card, at)).rejects.toThrow(/composio-personal has no GMAIL_SEND_DRAFT/);
    const refused = server(["GMAIL_SEND_DRAFT"], { content: [{ type: "text", text: "not allowed" }], isError: true });
    await expect(refused.run("GMAIL_SEND_DRAFT", {}, card, at)).rejects.toThrow("not allowed");
  });
});

describe("createDraftActions", () => {
  const card = (patch: Partial<EmailDraftCardData> = {}): EmailDraftCardData => ({
    draftId: "r-1", account: "ca_1", gmailThreadId: "t-1", to: ["ada@example.com"], cc: [], bcc: ["me@example.com"], subject: "Hi", body: "Hello", state: "open", ...patch,
  });
  const setup = (draft = card(), options: { fail?: string; refusal?: string; now?: number } = {}) => {
    const store = memoryStore();
    store.rows.push({ id: "d1", role: "bot", kind: "draft", at: 1, emailDraft: draft, text: "" });
    const calls: Array<[string, Record<string, unknown>, string | undefined]> = [];
    const states: string[] = [];
    const decided: string[] = [];
    const actions = createDraftActions({
      store,
      run: async (slug, args, card) => {
        states.push(store.rows[0]!.emailDraft!.state);
        calls.push([slug, args, card.account]);
        if (options.fail) throw new Error(options.fail);
        return {};
      },
      refusal: () => options.refusal ?? null,
      decided: (_press, _message, _card, tool) => decided.push(tool),
      now: () => options.now ?? 1_000,
    });
    return { store, calls, states, decided, actions };
  };
  const by = { kind: "loopback" } as const;

  it("marks the card sending before Gmail sends the stored draft from its own account", async () => {
    const { store, calls, states, decided, actions } = setup();
    const result = await actions.press({ threadId: "th", messageId: "d1", action: "send", by });
    expect(result.status).toBe(200);
    expect(calls).toEqual([["GMAIL_SEND_DRAFT", { user_id: "me", draft_id: "r-1" }, "ca_1"]]);
    expect(states).toEqual(["sending"]);
    expect(decided).toEqual(["GMAIL_SEND_DRAFT"]);
    expect(store.rows[0]!.emailDraft).toMatchObject({ state: "sent", by, stateAt: 1_000 });
    expect(store.rows[0]!.text).toBe("Sent email to ada@example.com: Hi");
    expect((await actions.press({ threadId: "th", messageId: "d1", action: "send", by })).status).toBe(409);
    expect(calls).toHaveLength(1);
  });

  it("saves the person's changes into the draft before sending, keeping bcc and the thread", async () => {
    const { store, calls, actions } = setup();
    const edits = { to: ["ada@example.com", "cy@example.com"], cc: ["dee@example.com"], subject: "Hi", body: "Hello again" };
    await actions.press({ threadId: "th", messageId: "d1", action: "send", edits, by });
    expect(calls.map(([slug]) => slug)).toEqual(["GMAIL_UPDATE_DRAFT", "GMAIL_SEND_DRAFT"]);
    expect(calls[0]![1]).toEqual({
      user_id: "me", draft_id: "r-1", recipient_email: "ada@example.com", extra_recipients: ["cy@example.com"], cc: ["dee@example.com"],
      bcc: ["me@example.com"], subject: "Hi", body: "Hello again", is_html: false, thread_id: "t-1",
    });
    expect(store.rows[0]!.emailDraft).toMatchObject({ state: "sent", body: "Hello again", cc: ["dee@example.com"] });
  });

  it("saves a changed formatted body as HTML", async () => {
    const { store, calls, actions } = setup(card({ html: true, body: "<p>Hi</p>" }));
    const edits = { to: ["ada@example.com"], cc: [], subject: "Hi", body: "<p>Hi</p><ul><li>one</li></ul>" };
    expect((await actions.press({ threadId: "th", messageId: "d1", action: "save", edits, by })).status).toBe(200);
    expect(calls[0]![1]).toMatchObject({ body: "<p>Hi</p><ul><li>one</li></ul>", is_html: true });
    expect(store.rows[0]!.emailDraft).toMatchObject({ state: "open", html: true, body: "<p>Hi</p><ul><li>one</li></ul>" });
  });

  it("skips the update when nothing changed, and save leaves the card open", async () => {
    const { store, calls, actions } = setup();
    await actions.press({ threadId: "th", messageId: "d1", action: "save", edits: { to: ["ada@example.com"], cc: [], subject: "Hi", body: "Hello" }, by });
    expect(calls).toEqual([]);
    expect(store.rows[0]!.emailDraft!.state).toBe("open");
    expect(store.rows[0]!.emailDraft!.stateAt).toBeUndefined();
  });

  it("discards through Gmail", async () => {
    const { store, calls, actions } = setup();
    await actions.press({ threadId: "th", messageId: "d1", action: "discard", by });
    expect(calls[0]![0]).toBe("GMAIL_DELETE_DRAFT");
    expect(store.rows[0]!.emailDraft!.state).toBe("discarded");
  });

  it("reopens the card with Gmail's own words when a send fails", async () => {
    const { store, actions } = setup(card(), { fail: "Invalid To header" });
    const result = await actions.press({ threadId: "th", messageId: "d1", action: "send", by });
    expect(result).toEqual({ status: 502, body: { error: "Couldn't send this draft. Invalid To header." } });
    expect(store.rows[0]!.emailDraft).toMatchObject({ state: "open", error: "Couldn't send this draft. Invalid To header." });
  });

  it("closes the card when Gmail no longer has the draft, sent or deleted outside the card", async () => {
    const composio = `{"successful":false,"data":{"results":[{"response":{"successful":false,"data":{"message":"An error occurred: Status 400 Reason Message not a draft","status_code":400},"error":"An error occurred: Status 400 Reason Message not a draft"},"error":"An error occurred: Status 400 Reason Message not a draft`;
    const { store, actions } = setup(card(), { fail: composio, now: 5_000 });
    expect(await actions.press({ threadId: "th", messageId: "d1", action: "discard", by })).toMatchObject({ status: 200, body: { emailDraft: { state: "gone" } } });
    expect(store.rows[0]!.emailDraft).toMatchObject({ state: "gone", stateAt: 5_000, by });
    expect(store.rows[0]!.text).toBe("Draft sent or deleted in Gmail to ada@example.com: Hi");
    expect((await actions.press({ threadId: "th", messageId: "d1", action: "send", by })).status).toBe(409);
    const missing = setup(card(), { fail: "Requested entity was not found." });
    await missing.actions.press({ threadId: "th", messageId: "d1", action: "send", by });
    expect(missing.store.rows[0]!.emailDraft!.state).toBe("gone");
  });

  it("reads the answered email in Gmail from the draft's own account, for a reply the bot may still reach", async () => {
    const reply = setup(card({ reply: true }));
    expect(await reply.actions.answers("th", "d1")).toMatchObject({ status: 404 });
    expect(reply.calls).toEqual([["GMAIL_FETCH_MESSAGE_BY_THREAD_ID", { user_id: "me", thread_id: "t-1" }, "ca_1"]]);
    expect(await setup(card({ reply: true }), { refusal: "No Gmail." }).actions.answers("th", "d1")).toEqual({ status: 403, body: { error: "No Gmail." } });
    expect(await setup(card({ reply: true }), { fail: "An error occurred: Not found" }).actions.answers("th", "d1")).toEqual({ status: 502, body: { error: "Not found" } });
    const fresh = setup(card());
    expect(await fresh.actions.answers("th", "d1")).toMatchObject({ status: 404 });
    expect(fresh.calls).toEqual([]);
  });

  it("reads Gmail's words out of Composio's wrapped failures", () => {
    expect(gmailReason(`{"successful":false,"data":{"results":[{"response":{"successful":false,"data":{"message":"An error occurred: Status 400 Reason Invalid To header","status_code":400}`)).toBe("Invalid To header");
    expect(gmailReason("Gmail answered HTTP 502.")).toBe("Gmail answered HTTP 502.");
  });

  it("refuses when the bot lost Gmail or while busy", async () => {
    expect((await setup(card(), { refusal: "off" }).actions.press({ threadId: "th", messageId: "d1", action: "send", by })).status).toBe(403);
    expect((await setup(card({ state: "sending", stateAt: 900 })).actions.press({ threadId: "th", messageId: "d1", action: "send", by })).status).toBe(409);
    expect((await setup().actions.press({ threadId: "th", messageId: "nope", action: "send", by })).status).toBe(404);
  });

  it("asks before sending again after a server stopped mid-send", async () => {
    const left = card({ state: "sending", stateAt: 0 });
    const { calls, actions } = setup(left, { now: 10 * 60_000 });
    const first = await actions.press({ threadId: "th", messageId: "d1", action: "send", by });
    expect(first.status).toBe(409);
    expect(first.body).toMatchObject({ code: "uncertain" });
    expect(calls).toEqual([]);
    expect((await actions.press({ threadId: "th", messageId: "d1", action: "send", again: true, by })).status).toBe(200);
    expect(calls).toHaveLength(1);
  });
});
