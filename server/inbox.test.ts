import { describe, expect, it } from "vitest";
import type { NotificationLogEntry } from "../shared/notification.ts";
import type { NeedsYouItem } from "../shared/today.ts";
import { INBOX_NEW_LIMIT, inboxItems, quotesMessage, type InboxSources } from "./inbox.ts";

let count = 0;
const entry = (over: Partial<NotificationLogEntry>): NotificationLogEntry => ({
  id: `n${++count}`, at: 100, kind: "done", botId: "iris", botName: "Iris", threadId: "iris-main", title: "Iris finished", body: "Informe listo", read: false, ...over,
});
const question = (over: Partial<Extract<NeedsYouItem, { kind: "question" }>> = {}): NeedsYouItem =>
  ({ kind: "question", id: "q1", at: 50, botId: "leo", threadId: "room", text: "¿Lo publico?", ...over }) as NeedsYouItem;

const inbox = (over: Partial<InboxSources>) => inboxItems({
  needs: [], waiting: [], log: [], done: new Set(),
  botName: (id) => ({ iris: "Iris", leo: "Leo" })[id],
  roomName: (id) => (id === "room" ? "Equipo web" : undefined), answered: () => false, messageBehind: (threadId) => ({ id: `${threadId}-message`, sure: true }), ...over,
});

describe("the inbox", () => {
  it("holds what a bot really said, with the message that says it", () => {
    expect(inbox({ log: [entry({ id: "n", at: 7 })] })).toEqual([
      { id: "n", at: 7, reason: "message", needsYou: false, botId: "iris", botName: "Iris", threadId: "iris-main", messageId: "iris-main-message", text: "Informe listo" },
    ]);
  });

  it("puts what rests on the person before what is new, however old", () => {
    const items = inbox({ needs: [question({ at: 5 })], log: [entry({ at: 900 })] });
    expect(items.map((item) => [item.threadId, item.needsYou, item.roomName])).toEqual([["room", true, "Equipo web"], ["iris-main", false, undefined]]);
  });

  it("lets a question go once the person has written in that conversation, unless its bot still waits", () => {
    const asked = { needs: [question({ at: 50 })], answered: () => true };
    expect(inbox(asked)).toEqual([]);
    expect(inbox({ ...asked, waiting: [{ botId: "leo", threadId: "room" }] })).toHaveLength(1);
    expect(inbox({ ...asked, answered: () => false })).toHaveLength(1);
  });

  it("keeps one row per conversation, the newest", () => {
    const items = inbox({ log: [entry({ id: "b", at: 9 }), entry({ id: "a", at: 3 }), entry({ id: "c", at: 1, threadId: "other" })] });
    expect(items.map((item) => item.id)).toEqual(["b", "c"]);
  });

  it("leaves out what was read, an ask that no longer waits, and a bot that is gone", () => {
    expect(inbox({ log: [entry({ read: true }), entry({ kind: "question", threadId: "x" }), entry({ botId: "gone", threadId: "y" })] })).toEqual([]);
  });

  it("asks for the person where a bot failed or named them, until read", () => {
    const items = inbox({ log: [entry({ kind: "routine-failed", threadId: "a" }), entry({ kind: "mention", threadId: "b" })] });
    expect(items.map((item) => [item.reason, item.needsYou])).toEqual([["failed", true], ["mention", true]]);
  });

  it("shows a conversation at rest on the person with its latest ask", () => {
    const waiting = [{ botId: "iris", threadId: "iris-main" }];
    const log = [entry({ id: "ask", at: 8, kind: "sign-in", body: "Entra en Sanity", read: true })];
    expect(inbox({ waiting, log })).toMatchObject([{ id: "ask", reason: "waiting", needsYou: true, text: "Entra en Sanity" }]);
    expect(inbox({ waiting })).toMatchObject([{ id: "waiting-iris-main", needsYou: true }]);
  });

  it("does not bring a conversation back under another name once it is done", () => {
    const waiting = [{ botId: "leo", threadId: "room" }];
    expect(inbox({ waiting, needs: [question({ at: 50 })], done: new Set(["q1"]) })).toEqual([]);
    const later = [entry({ id: "later", at: 90, kind: "question", botId: "leo", threadId: "room", body: "¿Y ahora?" })];
    expect(inbox({ waiting, needs: [question({ at: 50 })], done: new Set(["q1"]), log: later })).toMatchObject([{ id: "later" }]);
  });

  it("drops a reminder no message in the chat says", () => {
    const log = [entry({ kind: "nudge", body: "Paga netcup" })];
    expect(inbox({ log, messageBehind: () => ({ id: "m", sure: false }) })).toEqual([]);
    expect(inbox({ log })).toHaveLength(1);
  });

  it("shows at most its limit of new conversations", () => {
    const log = Array.from({ length: INBOX_NEW_LIMIT + 5 }, (_, index) => entry({ threadId: `t${index}` }));
    expect(inbox({ log })).toHaveLength(INBOX_NEW_LIMIT);
  });
});

describe("quotesMessage", () => {
  it("knows its message through Markdown, a cut and a routine's name", () => {
    expect(quotesMessage("Informe listo con 3 enlaces…", "**Informe listo** con 3 [enlaces](https://a.b)")).toBe(true);
    expect(quotesMessage("Blog diario: Publicado el artículo", "Publicado el artículo de hoy")).toBe(true);
    expect(quotesMessage("Otra cosa", "Publicado el artículo de hoy")).toBe(false);
    expect(quotesMessage("", "Publicado")).toBe(false);
  });
});
