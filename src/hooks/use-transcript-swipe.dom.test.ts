// @vitest-environment happy-dom
import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTranscriptSwipe } from "./use-transcript-swipe";

let host: HTMLDivElement;
let root: Root;
const onReply = vi.fn<(id: string) => void>();

function Chat() {
  const scroller = useRef<HTMLDivElement>(null);
  useTranscriptSwipe(scroller, onReply);
  return createElement("div", { ref: scroller, id: "scroller" },
    createElement("div", { "data-mid": "m1" },
      createElement("div", { "data-message-row": "" },
        createElement("p", null, "hello"),
        createElement("div", { id: "table", style: { overflowX: "auto" } }, "wide"))));
}

const scroller = () => host.querySelector<HTMLElement>("#scroller")!;
const row = () => host.querySelector<HTMLElement>("[data-message-row]")!;
function wheel(target: Element, deltaX: number, deltaY = 0): WheelEvent {
  const event = new WheelEvent("wheel", { bubbles: true, cancelable: true });
  Object.defineProperties(event, { deltaX: { value: deltaX }, deltaY: { value: deltaY } });
  target.dispatchEvent(event);
  return event;
}

beforeEach(async () => {
  vi.useFakeTimers();
  onReply.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(Chat)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("swiping the transcript with a trackpad", () => {
  it("slides every row to show the times, and springs back when the hand rests", () => {
    expect(wheel(row(), 30).defaultPrevented).toBe(true);
    expect(scroller().dataset.swipe).toBe("peek");
    expect(scroller().style.getPropertyValue("--swipe")).toBe("-30px");
    vi.advanceTimersByTime(100);
    expect(scroller().hasAttribute("data-swipe-settling")).toBe(true);
    vi.advanceTimersByTime(500);
    expect(scroller().hasAttribute("data-swipe")).toBe(false);
    expect(onReply).not.toHaveBeenCalled();
  });

  it("pulls one row the other way and replies to it past the trigger", () => {
    wheel(row(), -40);
    wheel(row(), -30);
    expect(row().dataset.swipe).toBe("reply");
    vi.advanceTimersByTime(100);
    expect(onReply).toHaveBeenCalledExactlyOnceWith("m1");
  });

  it("does not reply to a short pull", () => {
    wheel(row(), -40);
    vi.advanceTimersByTime(100);
    expect(onReply).not.toHaveBeenCalled();
  });

  it("leaves a vertical scroll and a wide table alone", () => {
    expect(wheel(row(), 3, 40).defaultPrevented).toBe(false);
    vi.advanceTimersByTime(100);
    const table = host.querySelector<HTMLElement>("#table")!;
    Object.defineProperties(table, { scrollWidth: { value: 900 }, clientWidth: { value: 300 } });
    expect(wheel(table, 40).defaultPrevented).toBe(false);
    expect(scroller().hasAttribute("data-swipe")).toBe(false);
  });
});
