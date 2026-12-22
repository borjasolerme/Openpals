// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Action } from "@/state/store-types";
import { failedSends, forgetFailedSend, reloadFailedSends, sendOrKeep, type ComposerSend } from "./failed-sends";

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

describe("messages that failed to send", () => {
  it("keeps nothing while a send is under way", () => {
    expect(attempt()).toMatchObject(send);
    expect(failedSends(draft)).toEqual([]);
  });

  it("keeps the whole message when it fails, across a restart, in its own conversation", () => {
    attempt().onError!();
    reloadFailedSends();
    expect(failedSends(draft)).toEqual([send]);
    expect(failedSends("bot:b1:t2")).toEqual([]);
  });

  it("sends the same message with the same id again, and keeps it once if that fails too", () => {
    attempt().onError!();
    const again = attempt(failedSends(draft)[0]!);
    expect(again.sendId).toBe("s1");
    expect(failedSends(draft)).toEqual([]);
    again.onError!();
    again.onError!();
    expect(failedSends(draft)).toHaveLength(1);
  });

  it("forgets only the message that was deleted", () => {
    attempt().onError!();
    attempt({ ...send, sendId: "s2" }).onError!();
    forgetFailedSend(draft, "s1");
    expect(failedSends(draft).map((one) => one.sendId)).toEqual(["s2"]);
  });

  it("ignores what it cannot read in storage", () => {
    localStorage.setItem("openpals-failed-sends", '{"bot:b1:t1":[{"type":"send"},null],"x":3}');
    reloadFailedSends();
    expect(failedSends(draft)).toEqual([]);
  });
});
