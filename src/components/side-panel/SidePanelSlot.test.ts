// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { SIDE_PANEL_DEFAULT_WIDTH, SIDE_PANEL_MIN_WIDTH } from "@/lib/side-panel";
import type { SidePanelKind } from "@/state/store-types";
import { SidePanelSlot } from "./SidePanelSlot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROOM = 1200;
const onClose = vi.fn();
let host: HTMLDivElement, root: Root;

const slot = () => host.querySelector<HTMLElement>(".side-panel")!;
const edge = () => host.querySelector<HTMLElement>("[role=separator]")!;
const width = () => slot().style.getPropertyValue("--side-panel-width");
const drawn = () => host.querySelector("[data-drawn]")?.textContent ?? null;
const press = (target: EventTarget, key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => { target.dispatchEvent(event); });
  return event;
};
const pointer = (type: string, clientX: number) =>
  act(() => { edge().dispatchEvent(new PointerEvent(type, { clientX, button: 0, pointerId: 1, bubbles: true })); });
const render = (kind: SidePanelKind | null) => act(() => root.render(createElement("div", null,
  createElement("main", null, createElement("button", { id: "opener" }), createElement("textarea", { id: "field" })),
  createElement(SidePanelSlot, {
    kind, onClose, render: (shown) => createElement("aside", { "data-drawn": "" }, shown, createElement("button", { id: "inside" })),
  }))));
const $ = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!;

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  vi.useFakeTimers();
  onClose.mockReset();
  const panelWidth = () => Number.parseInt(width(), 10);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    if (this.tagName === "MAIN") return ROOM - panelWidth();
    return this === slot() ? panelWidth() : 0;
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the side panel's column", () => {
  it("draws a saved width no wider than the chat can spare, and keeps the saved one", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    localStorage.setItem("openpals-side-panel-width", "700");
    await render("settings");
    expect(width()).toBe("600px");
    expect(localStorage.getItem("openpals-side-panel-width")).toBe("700");
    vi.unstubAllGlobals();
  });

  it("keeps the width when its edge is clicked without being dragged", async () => {
    localStorage.setItem("openpals-side-panel-width", "400");
    await render("settings");
    pointer("pointerdown", 500);
    pointer("pointerup", 500);
    expect(localStorage.getItem("openpals-side-panel-width")).toBe("400");
  });

  it("stands still when the window starts with the panel open", async () => {
    await render("settings");
    expect([slot().dataset.state, slot().hasAttribute("data-moving"), drawn()]).toEqual(["open", false, "settings"]);
  });

  it("keeps the panel drawn, and out of reach, until it has finished closing", async () => {
    await render("settings");
    await render(null);
    expect([slot().dataset.state, slot().inert, drawn()]).toEqual(["closing", true, "settings"]);
    await act(() => vi.advanceTimersByTime(300));
    expect([slot().dataset.state, drawn()]).toEqual(["closed", null]);
  });

  it("changes what it shows in place, without moving", async () => {
    await render("settings");
    await render("computer");
    expect([slot().hasAttribute("data-moving"), drawn()]).toEqual([false, "computer"]);
  });
});

describe("Escape", () => {
  it("closes the panel wherever focus is", async () => {
    await render("settings");
    $("field").focus();
    expect(press($("field"), "Escape").defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("belongs first to whatever already used it, and to a menu or dialog that is not already leaving", async () => {
    await render("settings");
    $("inside").addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    press($("inside"), "Escape");
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.getClientRects = () => [{}] as unknown as DOMRectList;
    document.body.append(menu);
    press($("inside"), "Escape");
    expect(onClose).not.toHaveBeenCalled();
    menu.setAttribute("inert", "");
    press($("inside"), "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    menu.remove();
  });

  it("does nothing while no panel is open", async () => {
    await render(null);
    expect(press(document.body, "Escape").defaultPrevented).toBe(false);
  });
});

describe("focus", () => {
  it("goes into the panel from the button that opened it, and back to that button", async () => {
    await render(null);
    $("opener").focus();
    await render("settings");
    expect(document.activeElement).toBe(slot());
    $("inside").focus();
    await render(null);
    expect(document.activeElement).toBe($("opener"));
  });

  it("stays in a field the person is typing in, both ways", async () => {
    await render(null);
    $("field").focus();
    await render("settings");
    expect(document.activeElement).toBe($("field"));
    await render(null);
    expect(document.activeElement).toBe($("field"));
  });
});

describe("the edge that resizes it", () => {
  it("is a named vertical separator that says the panel's width", async () => {
    await render("settings");
    expect(edge().getAttribute("aria-label")).toBe("Resize panel");
    expect(edge().getAttribute("aria-orientation")).toBe("vertical");
    expect(edge().tabIndex).toBe(0);
    expect(edge().getAttribute("aria-valuenow")).toBe(String(SIDE_PANEL_DEFAULT_WIDTH));
  });

  it("follows the arrow keys between the minimum and half of the room", async () => {
    await render("settings");
    press(edge(), "ArrowLeft");
    expect(width()).toBe("360px");
    press(edge(), "Home");
    expect(width()).toBe(`${SIDE_PANEL_MIN_WIDTH}px`);
    press(edge(), "End");
    expect(width()).toBe(`${ROOM / 2}px`);
  });

  it("follows a drag, and saves the width when it is let go", async () => {
    await render("settings");
    await pointer("pointerdown", 800);
    expect([slot().hasAttribute("data-resizing"), document.body.style.cursor]).toEqual([true, "col-resize"]);
    await pointer("pointermove", 700);
    expect([width(), localStorage.length]).toEqual(["420px", 0]);
    await pointer("pointerup", 700);
    expect([slot().hasAttribute("data-resizing"), document.body.style.cursor]).toEqual([false, ""]);
    act(() => root.unmount());
    root = createRoot(host);
    await render("computer");
    expect(width(), "every panel shares it").toBe("420px");
    await act(() => { edge().dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(width()).toBe(`${SIDE_PANEL_DEFAULT_WIDTH}px`);
  });

  it("closes when it is let go well under the minimum, and opens again at the width it had", async () => {
    await render("settings");
    await pointer("pointerdown", 800);
    await pointer("pointermove", 900);
    expect(width()).toBe(`${SIDE_PANEL_MIN_WIDTH}px`);
    expect(onClose).not.toHaveBeenCalled();
    await pointer("pointerup", 900);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(width()).toBe(`${SIDE_PANEL_DEFAULT_WIDTH}px`);
  });
});
