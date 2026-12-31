// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Action } from "@/state/store-types";
import type { ComposerSend } from "./failed-sends";

const DRAFT = "bot:b1:t1";
const message = (sendId: string): ComposerSend => ({ type: "send", botId: "b1", threadId: "t1", sendId, text: `text of ${sendId}` });
type Sent = Extract<Action, { type: "send" }>;

const open: { target: EventTarget; timers: Set<ReturnType<typeof setTimeout>> }[] = [];
const realSetItem = Storage.prototype.setItem;

/** A page of its own: its own copy of the module, its own timers, and storage events only for what other pages write. */
async function openPage() {
  const page = { target: new EventTarget(), timers: new Set<ReturnType<typeof setTimeout>>() };
  open.push(page);
  vi.resetModules();
  const listen = vi.spyOn(window, "addEventListener").mockImplementation((type: string, listener: unknown) => page.target.addEventListener(type, listener as EventListener));
  const lib = await import("./failed-sends");
  listen.mockRestore();
  const sent: Sent[] = [];
  const dispatch = (action: Action) => { sent.push(action as Sent); };
  return {
    sent,
    listed: () => lib.failedSends(DRAFT).map((send) => send.sendId),
    send: (sendId: string) => { inPage(page, () => lib.sendOrKeep(dispatch, DRAFT, message(sendId))); },
    connect: () => { inPage(page, () => lib.resendLostMessages(dispatch)); },
    answer: (index: number, outcome: "accepted" | "refused" | "lost") => inPage(page, () => outcome === "accepted" ? sent[index]!.onAccepted!() : sent[index]!.onError!(outcome === "lost")),
    close: () => {
      inPage(page, () => page.target.dispatchEvent(new Event("pagehide")));
      open.splice(open.indexOf(page), 1);
      lib.reloadFailedSends();
    },
    crash: () => {
      open.splice(open.indexOf(page), 1);
      lib.reloadFailedSends();
    },
  };
}

let writing: (typeof open)[number] | null = null;
function inPage(page: (typeof open)[number], run: () => void) {
  const outer = writing;
  writing = page;
  try { run(); } finally { writing = outer; }
}

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
    if (this.getItem(key) === value) return;
    realSetItem.call(this, key, value);
    const from = writing;
    for (const page of open) {
      if (page === from) continue;
      queueMicrotask(() => { if (open.includes(page)) inPage(page, () => page.target.dispatchEvent(new StorageEvent("storage", { key }))); });
    }
  });
});
afterEach(() => {
  open.length = 0;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("shows and sends nothing in another window while a message is on its way, however long that takes", async () => {
  const [a, b] = [await openPage(), await openPage()];
  b.connect();
  a.send("s1");
  for (let minute = 0; minute < 6; minute++) {
    await vi.advanceTimersByTimeAsync(60_000);
    b.connect();
    expect(b.listed()).toEqual([]);
  }
  expect(b.sent).toEqual([]);
  a.answer(0, "accepted");
  await settle();
  expect([a.listed(), b.listed(), b.sent]).toEqual([[], [], []]);
});

it("shows a refused message in both windows, and one that was given up on waits in both", async () => {
  const [a, b] = [await openPage(), await openPage()];
  b.connect();
  a.send("s1");
  a.send("s2");
  a.answer(0, "refused");
  a.answer(1, "lost");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(a.listed()).toEqual(["s1", "s2"]);
  expect(b.listed()).toEqual(["s1", "s2"]);
  expect(b.sent).toEqual([]);
});

it("is taken over by the other window at once when its own closes, in order", async () => {
  const [a, b] = [await openPage(), await openPage()];
  b.connect();
  a.send("s1");
  a.send("s2");
  await settle();
  a.close();
  await settle();
  expect(b.sent.map((send) => send.sendId)).toEqual(["s1"]);
  b.answer(0, "accepted");
  await settle();
  expect(b.sent.map((send) => send.sendId)).toEqual(["s1", "s2"]);
  b.answer(1, "accepted");
  expect(b.listed()).toEqual([]);
});

it("is sent once by a page opened again after a reload, and by one opened after a crash as soon as that is known", async () => {
  const a = await openPage();
  a.send("s1");
  a.close();
  const reloaded = await openPage();
  reloaded.connect();
  expect(reloaded.sent.map((send) => send.sendId)).toEqual(["s1"]);
  await settle();
  reloaded.crash();

  const reopened = await openPage();
  reopened.connect();
  expect(reopened.sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(reopened.sent.map((send) => send.sendId)).toEqual(["s1"]);
  reopened.answer(0, "lost");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(reopened.sent).toHaveLength(1);
  expect(reopened.listed()).toEqual(["s1"]);
});
