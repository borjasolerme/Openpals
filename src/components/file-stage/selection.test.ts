// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { watchSelection } from "./selection";
import type { StageTarget } from "./stage-context";

let root: HTMLElement, outside: HTMLElement;
const offer = vi.fn<(target: StageTarget | null) => void>();

function selectIn(element: HTMLElement, start: number, end: number) {
  const range = document.createRange();
  range.setStart(element.firstChild!, start);
  range.setEnd(element.firstChild!, end);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  vi.advanceTimersByTime(200);
}

beforeEach(() => {
  vi.useFakeTimers();
  offer.mockClear();
  root = document.body.appendChild(document.createElement("div"));
  root.innerHTML = '<p data-page="2">Tonnage by terminal</p>';
  outside = document.body.appendChild(document.createElement("p"));
  outside.textContent = "A message in the chat";
});
afterEach(() => {
  document.getSelection()?.removeAllRanges();
  root.remove();
  outside.remove();
  vi.useRealTimers();
});

describe("watchSelection", () => {
  it("offers the selected text with its place once the selection settles", () => {
    const stop = watchSelection({ document, root, place: (range) => `page ${range.startContainer.parentElement?.dataset.page}`, offer });
    selectIn(root.querySelector("p")!, 0, 7);
    expect(offer).toHaveBeenCalledOnce();
    expect(offer.mock.calls[0]![0]).toMatchObject({ text: "Tonnage", place: "page 2" });
    stop();
  });

  it("places the selection by the frame's corner for a selection inside a frame", () => {
    const stop = watchSelection({ document, root, origin: () => ({ left: 300, top: 80 }), offer });
    selectIn(root.querySelector("p")!, 0, 7);
    for (const rect of offer.mock.calls[0]![0]!.rects()) {
      expect(rect.left).toBeGreaterThanOrEqual(300);
      expect(rect.top).toBeGreaterThanOrEqual(80);
    }
    stop();
  });

  it("ignores a selection outside the file and withdraws the offer when the selection leaves it", () => {
    const stop = watchSelection({ document, root, offer });
    selectIn(outside, 0, 9);
    expect(offer).not.toHaveBeenCalled();
    selectIn(root.querySelector("p")!, 0, 7);
    selectIn(outside, 0, 9);
    expect(offer).toHaveBeenLastCalledWith(null);
    stop();
  });

  it("clears the document's selection through the offer, and withdraws the offer when it stops watching", () => {
    const stop = watchSelection({ document, root, offer });
    selectIn(root.querySelector("p")!, 0, 7);
    offer.mock.calls[0]![0]!.clear();
    expect(document.getSelection()!.rangeCount).toBe(0);
    stop();
    expect(offer).toHaveBeenLastCalledWith(null);
  });
});
