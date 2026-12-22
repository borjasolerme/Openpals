// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Dialog, DialogBody, DialogHeader, DialogPanel, EXITS } from "./Dialog";

let root: Root;
let exit: (EventTarget & { animationName: string }) | null = null;
beforeEach(() => {
  exit = null;
  Object.defineProperty(HTMLElement.prototype, "getAnimations", { configurable: true, value: () => exit ? [exit] : [] });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  flushSync(() => root.unmount());
  document.body.innerHTML = "";
  Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
});

function dialog(onClose: () => void, props: { busy?: boolean; name?: string; inner?: ReactNode } = {}) {
  return createElement(Dialog, {
    open: true,
    onClose,
    busy: props.busy,
    children: (panelRef, close) => createElement(DialogPanel, { ref: panelRef },
      createElement(DialogHeader, { title: props.name ?? "Rename", onClose: close }),
      createElement(DialogBody, null, createElement("button", { type: "button" }, "Last"), props.inner)),
  });
}
function open(props: Parameters<typeof dialog>[1] = {}) {
  const onClose = vi.fn();
  flushSync(() => root.render(dialog(onClose, props)));
  const panel = document.querySelector<HTMLElement>('[role="dialog"]')!;
  return { onClose, panel, frame: panel.closest<HTMLElement>(".sheet-frame")! };
}
function press(target: EventTarget, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  flushSync(() => target.dispatchEvent(event));
  return event;
}
const closeButton = (panel: HTMLElement) => panel.querySelector<HTMLButtonElement>('[aria-label="Close"]')!;

describe("Dialog", () => {
  it("is a named sheet in a sheet frame that takes the focus", () => {
    const { panel, frame } = open();
    expect(panel.classList.contains("sheet")).toBe(true);
    expect(frame.querySelector(":scope > .ui-scrim")).not.toBeNull();
    expect(document.getElementById(panel.getAttribute("aria-labelledby")!)?.textContent).toBe("Rename");
    expect(document.activeElement).toBe(panel);
  });

  it("plays its exit first, then closes once, from Escape, the scrim or its close button", () => {
    for (const dismiss of [
      (panel: HTMLElement) => press(panel, "Escape"),
      (panel: HTMLElement) => flushSync(() => panel.parentElement!.querySelector(".ui-scrim")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))),
      (panel: HTMLElement) => flushSync(() => closeButton(panel).click()),
    ]) {
      const { onClose, panel, frame } = open();
      exit = Object.assign(new EventTarget(), { animationName: EXITS[0]! });
      dismiss(panel);
      expect(onClose).not.toHaveBeenCalled();
      expect(frame.hasAttribute("data-sheet-closing")).toBe(true);
      expect(frame.hasAttribute("inert")).toBe(true);
      flushSync(() => exit!.dispatchEvent(new Event("finish")));
      expect(onClose).toHaveBeenCalledTimes(1);
      exit = null;
      flushSync(() => root.render(null));
    }
  });

  it("closes at once with no exit to play, and in the end when an exit never reports its own", () => {
    const { onClose, panel } = open();
    press(panel, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    try {
      exit = Object.assign(new EventTarget(), { animationName: EXITS[1]! });
      press(panel, "Escape");
      vi.advanceTimersByTime(1_000);
      expect(onClose).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays while busy", () => {
    const { onClose, panel } = open({ busy: true });
    press(panel, "Escape");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps Tab inside and answers its keys before a window behind it can", () => {
    const { panel } = open();
    const behind = vi.fn();
    window.addEventListener("keydown", behind);
    const last = [...panel.querySelectorAll("button")].at(-1)!;
    last.focus();
    expect(press(last, "Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton(panel));
    press(panel, "Escape");
    expect(behind).not.toHaveBeenCalled();
    window.removeEventListener("keydown", behind);
  });

  it("closes only the dialog on top, even once the focus is lost", () => {
    const onInner = vi.fn();
    const { onClose } = open();
    flushSync(() => root.render(dialog(onClose, { inner: dialog(onInner, { name: "Sure?" }) })));
    press(document.body, "Escape");
    expect(onInner).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("waits for exit animations that styles.css defines", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../styles.css"), "utf8");
    for (const name of EXITS) {
      expect(css).toContain(`@keyframes ${name} {`);
      expect(css).toContain(`animation: var(--animate-${name});`);
    }
  });
});
