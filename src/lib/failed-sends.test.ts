// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Action } from "@/state/store-types";
import { failedSends, forgetFailedSend, reloadFailedSends, resendLostMessages, RESEND_WINDOW_MS, sendOrKeep, type ComposerSend } from "./failed-sends";

const send: ComposerSend = { type: "send", botId: "b1", threadId: "t1", sendId: "s1", text: "Fix this", replyToId: "m0", followUp: "queue", mentions: ["b2"] };
const draft = "bot:b1:t1";

function attempt(message: ComposerSend = send) {
  const dispatch = vi.fn<(action: Action) => void>();
  sendOrKeep(dispatch, draft, message);
  return dispatch.mock.calls[0]![0] as Extract<Action, { type: "send" }>;
}

beforeEach(() => {
  localStorage.clear();
  reloadFailedSends();
});
afterEach(() => { vi.useRealTimers(); });

describe("messages that failed to send", () => {
  it("lists nothing as failed while a send is under way", () => {
    expect(attempt()).toMatchObject(send);
    expect(failedSends(draft)).toEqual([]);
  });

  it("keeps the whole message when it fails, across a restart, in its own conversation", () => {
    attempt().onError!(true);
    reloadFailedSends();
    expect(failedSends(draft)).toEqual([expect.objectContaining(send)]);
    expect(failedSends("bot:b1:t2")).toEqual([]);
  });

  it("sends the same message with the same id again, and keeps it once if that fails too", () => {
    attempt().onError!(true);
    const again = attempt(failedSends(draft)[0]!);
    expect(again.sendId).toBe("s1");
    expect(failedSends(draft)).toEqual([]);
    again.onError!(true);
    again.onError!(true);
    expect(failedSends(draft)).toHaveLength(1);
  });

  it("forgets only the message that was deleted", () => {
    attempt().onError!(true);
    attempt({ ...send, sendId: "s2" }).onError!(true);
    forgetFailedSend(draft, "s1");
    expect(failedSends(draft).map((one) => one.sendId)).toEqual(["s2"]);
  });

  it("ignores what it cannot read in storage", () => {
    localStorage.setItem("openpals-failed-sends", '{"bot:b1:t1":[{"type":"send"},null],"x":3}');
    reloadFailedSends();
    expect(failedSends(draft)).toEqual([]);
  });
});

type Sent = Extract<Action, { type: "send" }>;
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

/** The page as it opens or reconnects, with every send it then makes. */
function reconnect() {
  const sent: Sent[] = [];
  resendLostMessages((action) => { sent.push(action as Sent); });
  return sent;
}

describe("a message that never reached the server", () => {
  it("is saved before it is sent, so closing the app meanwhile does not lose it, and is cleared once accepted", () => {
    const leaving = attempt();
    expect(localStorage.getItem("openpals-failed-sends")).toContain("Fix this");
    leaving.onAccepted!();
    expect(localStorage.getItem("openpals-failed-sends")).toBe("{}");
  });

  it("goes by itself with its own id after the app was closed while it was leaving", () => {
    attempt();
    window.dispatchEvent(new Event("pagehide"));
    reloadFailedSends();
    expect(failedSends(draft)).toHaveLength(1);
    const [again] = reconnect();
    expect(again).toMatchObject(send);
    expect(again).not.toHaveProperty("resendUntil");
    again!.onAccepted!();
    expect(failedSends(draft)).toEqual([]);
  });

  it("goes in the order it was written, each after the one before was accepted", async () => {
    for (const sendId of ["s1", "s2", "s3"]) attempt({ ...send, sendId }).onError!(true);
    const sent = reconnect();
    expect(sent.map((one) => one.sendId)).toEqual(["s1"]);
    sent[0]!.onAccepted!();
    await settle();
    expect(sent.map((one) => one.sendId)).toEqual(["s1", "s2"]);
    expect(reconnect()).toEqual([]);
    sent[1]!.onError!(true);
    await settle();
    expect(sent).toHaveLength(2);
    expect(failedSends(draft).map((one) => one.sendId)).toEqual(["s2", "s3"]);
  });

  it("never goes by itself once the server refused it, and lets the next one through", async () => {
    attempt().onError!(false);
    attempt({ ...send, sendId: "s2" }).onError!(true);
    const sent = reconnect();
    expect(sent.map((one) => one.sendId)).toEqual(["s2"]);
    sent[0]!.onError!(false);
    await settle();
    reloadFailedSends();
    expect(reconnect()).toEqual([]);
    expect(failedSends(draft)).toHaveLength(2);
  });

  it("waits for the person when it is old, or was kept before messages said how long they may go", () => {
    vi.useFakeTimers();
    attempt().onError!(true);
    vi.setSystemTime(Date.now() + RESEND_WINDOW_MS + 1);
    expect(reconnect()).toEqual([]);
    expect(failedSends(draft)).toHaveLength(1);
    localStorage.setItem("openpals-failed-sends", JSON.stringify({ [draft]: [send] }));
    expect(reconnect()).toEqual([]);
    attempt(failedSends(draft)[0]!).onError!(true);
    expect(reconnect()).toHaveLength(1);
  });

  it("does not lose what another window saved meanwhile", () => {
    attempt().onError!(true);
    localStorage.setItem("openpals-failed-sends", JSON.stringify({ "group:g1:t9": [{ type: "sendGroup", groupId: "g1", threadId: "t9", sendId: "s9", text: "from the other window" }] }));
    attempt({ ...send, sendId: "s2" }).onError!(true);
    expect(failedSends("group:g1:t9")).toHaveLength(1);
    expect(failedSends(draft).map((one) => one.sendId)).toEqual(["s2"]);
  });

  it("stays while the page is open when storage is full", () => {
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    attempt().onError!(true);
    attempt({ ...send, sendId: "s2" }).onError!(true);
    expect(failedSends(draft)).toHaveLength(2);
    full.mockRestore();
  });
});
