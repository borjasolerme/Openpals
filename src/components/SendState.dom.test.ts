// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { citationAttachment, serializeCitation } from "@/lib/citations";
import { failedSends, reloadFailedSends, sendOrKeep, type ComposerSend } from "@/lib/failed-sends";
import type { Action, Message } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn<(action: unknown) => void>() }));
vi.mock("@/state/store-select", async (original) => ({ ...await original<typeof import("@/state/store-select")>(), useStoreDispatch: () => fixture.dispatch }));
const { setLocale } = await import("@/lib/i18n");
const { FailedSends, SendingBar } = await import("./SendState");

const draft = "group:g1:t1";
const send: ComposerSend = { type: "sendGroup", groupId: "g1", threadId: "t1", sendId: "s1", text: "are you there?" };
let host: HTMLDivElement;
let root: Root;
const draw = (messages: Message[] = []) => act(async () => root.render(createElement(FailedSends, { draftId: draft, messages, simple: true, fallbackName: "Marta" })));
const button = (label: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === label)!;
const fail = () => sendOrKeep((action: Action) => { if (action.type === "sendGroup") action.onError?.(true); }, draft, send);

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  reloadFailedSends();
  fixture.dispatch.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("a message that failed to send", () => {
  it("stays in the chat and is sent again with the same id", async () => {
    fail();
    await draw();
    expect(host.textContent).toContain("are you there?");
    expect(host.textContent).toContain("Failed to send");
    await act(async () => button("Resend").click());
    expect(fixture.dispatch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(send));
    expect(host.textContent).toBe("");
  });

  it("folds when it is long, and shows what it answers and what it cites", async () => {
    const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    const asked: Message = { id: "m1", role: "bot", kind: "text", at: 1, text: "Which day suits you?" };
    const cited = citationAttachment({ ownerType: "group", ownerId: "g1", threadId: "t1", messageId: "m1" }, { text: "Which day", start: 0, end: 9, prefix: "", suffix: "" });
    sendOrKeep((action: Action) => { if (action.type === "sendGroup") action.onError?.(true); }, draft, { ...send, replyToId: "m1", text: `${send.text}\n\n${serializeCitation(cited)}` });
    await draw([asked]);
    expect(host.querySelector("[data-folded]")?.textContent).toBe("are you there?");
    expect(button("Show more")).toBeDefined();
    const quote = host.querySelector<HTMLButtonElement>("[data-reply-quote]")!;
    expect(quote.getAttribute("aria-label")).toBe("Replying to Marta: Which day suits you?");
    expect(host.textContent!.replace(quote.textContent!, "")).toContain("Which day");
    await act(async () => quote.click());
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "focusMessage", threadId: "t1", messageId: "m1" });
    height.mockRestore();
  });

  it("goes when the person deletes it", async () => {
    fail();
    await draw();
    await act(async () => button("Delete").click());
    expect(failedSends(draft)).toEqual([]);
    expect(host.textContent).toBe("");
  });

  it("goes by itself when it turns out to have arrived", async () => {
    fail();
    await draw([{ id: "m9", role: "user", kind: "text", at: 1, text: send.text, sendId: "s1" }]);
    expect(host.textContent).toBe("");
    expect(failedSends(draft)).toEqual([]);
  });
});

it("shows a message is still leaving only after two seconds", async () => {
  vi.useFakeTimers();
  await act(async () => root.render(createElement(SendingBar, { since: Date.now() })));
  expect(host.querySelector("[role=progressbar]")).toBeNull();
  await act(async () => { vi.advanceTimersByTime(2000); });
  expect(host.querySelector("[role=progressbar]")).not.toBeNull();
});
