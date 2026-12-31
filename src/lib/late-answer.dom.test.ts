// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Message } from "@/state/store-types";
import type { LiveStatus } from "@/state/turn-status";
import type { FirstReplyRescue } from "../../shared/first-reply-rescue";

vi.mock("@/state/store-select", () => ({ useStoreDispatch: () => vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { useTurnNow } = await import("@/components/NowCard");
const { TurnPresence } = await import("@/components/TurnPresence");
const { setLocale } = await import("./i18n");

const LATE = "The AI has not started answering yet";
const asked: Message = { id: "ask", role: "user", kind: "text", text: "Hello?", at: 0 };
const notice = (end: Partial<FirstReplyRescue> = {}): Message => ({
  id: "notice", role: "bot", kind: "activity", at: Date.now(),
  tool: { name: "notice: Pal hasn't heard back from Claude yet.", ok: true, rescue: { botId: "pal", threadId: "t", turnId: "turn", instanceId: "claude", ai: "Claude", ...end } },
});

function Line({ messages, status, advanced }: { messages: readonly Message[]; status: LiveStatus | null; advanced: boolean }) {
  const now = useTurnNow({ id: "pal", name: "Pal", threadId: "t" }, messages, messages.at(-1), { ended: false, status }, advanced);
  return createElement(TurnPresence, { avatar: null, visible: true, simple: !advanced, ...now });
}

let host: HTMLDivElement;
let root: Root;
const draw = (messages: readonly Message[], advanced: boolean, status: LiveStatus | null = null) => act(() => root.render(createElement(Line, { messages, status, advanced })));
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  setLocale("en");
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe.each([["Simple", false], ["Advanced", true]])("the working line in %s mode", (_mode, advanced) => {
  it("says the AI has not started answering 90 s into its silence, until its first output", () => {
    draw([asked], advanced);
    pass(20_000);
    const waiting = [asked, notice()];
    draw(waiting, advanced);
    pass(69_000);
    expect(host.textContent).not.toContain(LATE);
    pass(1_000);
    expect(host.textContent).toContain(LATE);
    draw(waiting, advanced, { activity: "thinking" });
    pass(1_000);
    expect(host.textContent).not.toContain(LATE);
    draw([asked, notice({ settled: true })], advanced);
    pass(1_000);
    expect(host.textContent).not.toContain(LATE);
  });

  it("never says it without the server's notice, nor once that turn is over", () => {
    draw([asked], advanced);
    pass(300_000);
    expect(host.textContent).not.toContain(LATE);
    draw([asked, notice({ over: true })], advanced);
    pass(300_000);
    expect(host.textContent).not.toContain(LATE);
  });

  it("says it at once in a chat opened later", () => {
    const messages = [asked, notice()];
    vi.advanceTimersByTime(120_000);
    draw(messages, advanced);
    expect(host.textContent).toContain(LATE);
  });
});
