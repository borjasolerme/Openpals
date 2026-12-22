// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SendKey } from "@/lib/send-key";

const fixture = vi.hoisted(() => ({ sendKey: "enter" as SendKey }));
vi.mock("@/lib/send-key", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/send-key")>(),
  useSendKey: () => fixture.sendKey,
}));

import { KeyboardShortcutsModal } from "./KeyboardShortcutsModal";

let root: Root;
beforeEach(() => {
  vi.stubGlobal("ogb", { platform: "win32" });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  flushSync(() => root.unmount());
  document.body.innerHTML = "";
  fixture.sendKey = "enter";
  vi.unstubAllGlobals();
});

const render = (open: boolean) => {
  flushSync(() => root.render(createElement(KeyboardShortcutsModal, { open, onClose: vi.fn() })));
  return document.querySelector<HTMLElement>('[role="dialog"]');
};

function keys(dialog: HTMLElement, label: string): string[] {
  const row = [...dialog.querySelectorAll("li")].find((item) => item.firstElementChild?.textContent === label)!;
  return [...row.querySelectorAll("kbd")].map((cap) => cap.textContent!);
}

describe("KeyboardShortcutsModal", () => {
  it("is a dialog named by its title, with the search focused and a way out", () => {
    const dialog = render(true)!;
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("Keyboard shortcuts");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Search shortcuts");
    expect(dialog.querySelector('[aria-label="Close keyboard shortcuts"]')).not.toBeNull();
  });

  it.each([
    ["enter", ["Enter"], ["Shift", "Enter"]],
    ["shift-enter", ["Shift", "Enter"], ["Enter"]],
    ["mod-enter", ["Ctrl", "Enter"], ["Enter"]],
  ] as const)("shows the send key chosen in Settings (%s)", (sendKey, send, newLine) => {
    fixture.sendKey = sendKey;
    const dialog = render(true)!;
    expect(keys(dialog, "Send message")).toEqual(send);
    expect(keys(dialog, "Insert new line without sending")).toEqual(newLine);
  });

  it("does not render when closed", () => {
    expect(render(false)).toBeNull();
  });
});
