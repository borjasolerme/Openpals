// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Message } from "@/state/store-types";
import { useNewMessages } from "./use-new-messages";

let root: Root;
let view: ReturnType<typeof useNewMessages>;
let scroller: HTMLDivElement;
const scrollRef: { current: HTMLDivElement | null } = { current: null };
let line: HTMLElement;
let lineBottom = 0;
const said = (id: string, kind: Message["kind"] = "text", role: Message["role"] = "bot"): Message => ({ id, role, kind, at: 1, text: id });
type Props = { messages: Message[]; following: boolean; unreadId?: string | null };
function Probe({ messages, following, unreadId = null }: Props) {
  view = useNewMessages({ conversation: "t1", messages, scrollRef, unreadId, following });
  return null;
}
const draw = (props: Props) => act(async () => {
  root.render(createElement(Probe, props));
  await new Promise((resolve) => requestAnimationFrame(resolve));
});

beforeEach(() => {
  root = createRoot(document.createElement("div"));
  scroller = document.createElement("div");
  line = document.createElement("div");
  line.setAttribute("data-unread-divider", "");
  scroller.append(line);
  document.body.append(scroller);
  scrollRef.current = scroller;
  vi.spyOn(line, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, lineBottom - 10, 100, 10));
});
afterEach(async () => {
  await act(async () => root.unmount());
  scroller.remove();
});

describe("messages out of view", () => {
  it("counts what bots said since the reader left the end, and not their steps", async () => {
    await draw({ messages: [said("a")], following: true });
    await draw({ messages: [said("a")], following: false });
    await draw({ messages: [said("a"), said("b"), said("step", "activity"), said("mine", "text", "user"), said("c")], following: false });
    expect(view.below).toBe(2);
    await act(async () => view.dismissBelow());
    expect(view.below).toBe(0);
    await draw({ messages: [said("a"), said("b"), said("c"), said("d")], following: false });
    await draw({ messages: [said("a"), said("b"), said("c"), said("d")], following: true });
    expect(view.below).toBe(0);
  });

  it("leads to the first message it counts when the unread line starts at a step that draws nothing", async () => {
    lineBottom = -300;
    await draw({ messages: [said("a"), said("step", "activity"), said("b"), said("c")], following: true, unreadId: "step" });
    expect(view.above).toBe(2);
    expect(view.firstUnreadId).toBe("b");
  });

  it("leads up to the unread line until it has been in view", async () => {
    const messages = [said("a"), said("b"), said("c")];
    lineBottom = -300;
    await draw({ messages, following: true, unreadId: "b" });
    expect(view.above).toBe(2);
    lineBottom = 40;
    await act(async () => { scroller.dispatchEvent(new Event("scroll")); });
    expect(view.above).toBe(0);
    lineBottom = -300;
    await act(async () => { scroller.dispatchEvent(new Event("scroll")); });
    expect(view.above).toBe(0);
  });
});
