// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Dialog, DialogPanel, SHEET_OUT, SLIDING_SHEET } from "./Dialog";

let root: Root;
let phone = false;
beforeEach(() => {
  phone = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: phone && query === SLIDING_SHEET, media: query }));
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function open(onClose = vi.fn()) {
  flushSync(() => root.render(createElement(Dialog, {
    open: true,
    onClose,
    children: (panelRef, close) => createElement(DialogPanel, { ref: panelRef, "aria-label": "Rename" },
      createElement("button", { type: "button", onClick: close }, "Cancel")),
  })));
  const panel = document.querySelector<HTMLElement>('[role="dialog"]')!;
  return { onClose, panel, frame: panel.closest<HTMLElement>(".sheet-frame")! };
}
const escape = () => flushSync(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
function animationEnd(target: HTMLElement, animationName: string) {
  const event = new Event("animationend", { bubbles: true });
  Object.defineProperty(event, "animationName", { value: animationName });
  flushSync(() => target.dispatchEvent(event));
}

describe("Dialog", () => {
  it("is a sheet in a sheet frame, so a phone shows it from the bottom edge", () => {
    const { panel, frame } = open();
    expect(panel.classList.contains("sheet")).toBe(true);
    expect(frame).not.toBeNull();
    expect(frame.querySelector(":scope > .ui-scrim")).not.toBeNull();
  });

  it("closes at once where the sheet does not slide", () => {
    const { onClose } = open();
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("on a phone slides the sheet away first, then closes once, from Escape, the scrim or the close passed to its content", () => {
    phone = true;
    for (const dismiss of [
      () => escape(),
      (frame: HTMLElement) => flushSync(() => frame.querySelector(".ui-scrim")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))),
      (frame: HTMLElement) => flushSync(() => frame.querySelector("button")!.click()),
    ]) {
      const { onClose, panel, frame } = open();
      dismiss(frame);
      expect(onClose).not.toHaveBeenCalled();
      expect(frame.hasAttribute("data-sheet-closing")).toBe(true);
      expect(frame.hasAttribute("inert")).toBe(true);
      animationEnd(panel, "fade-out");
      expect(onClose).not.toHaveBeenCalled();
      animationEnd(panel, SHEET_OUT);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(frame.hasAttribute("data-sheet-closing")).toBe(false);
      flushSync(() => root.render(null));
    }
  });

  it("closes a phone sheet whose exit never reports its end", () => {
    vi.useFakeTimers();
    try {
      phone = true;
      const { onClose } = open();
      escape();
      vi.advanceTimersByTime(1_000);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("slides under the same query styles.css uses, with an exit animation of that name", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../styles.css"), "utf8");
    expect(css).toContain(`@media ${SLIDING_SHEET} {`);
    expect(css).toContain(`@keyframes ${SHEET_OUT} {`);
    expect(css).toMatch(/\.sheet-frame\[data-sheet-closing\] \.sheet \{\s*animation: var\(--animate-sheet-out\);/);
  });
});
