// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CHAT_MIN_WIDTH, SIDE_PANEL_MIN_WIDTH, SidePanelHandle, useSidePanelResize, type SidePanelKind } from "./SidePanelResize";
import { setLocale } from "@/lib/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CHAT = 800;
const DEFAULT = 400;
let host: HTMLDivElement, root: Root;

function Row({ kind }: { kind: SidePanelKind }) {
  const resize = useSidePanelResize(kind);
  return createElement("div", null,
    createElement("main"),
    createElement("aside", resize.panel, createElement(SidePanelHandle, { handle: resize.handle })));
}

const panel = () => host.querySelector<HTMLElement>("aside")!;
const handle = () => host.querySelector<HTMLElement>("[role=separator]")!;
const width = () => panel().style.getPropertyValue("--side-panel-width");
const press = (key: string) => act(() => { handle().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
const render = (kind: SidePanelKind = "file") => act(() => root.render(createElement(Row, { kind })));

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    if (this.tagName === "MAIN") return CHAT;
    if (this.tagName === "ASIDE") return Number.parseInt(this.style.getPropertyValue("--side-panel-width") || String(DEFAULT), 10);
    return 0;
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("a docked panel's resize handle", () => {
  it("is a focusable vertical separator with a name, a hint and its bounds", () => {
    render();
    expect(handle().getAttribute("aria-label")).toBe("Resize panel");
    expect(handle().getAttribute("aria-orientation")).toBe("vertical");
    expect(handle().title).toContain("Double-click to reset");
    expect(handle().tabIndex).toBe(0);
    expect(handle().getAttribute("aria-valuemin")).toBe(String(SIDE_PANEL_MIN_WIDTH));
    expect(handle().getAttribute("aria-valuenow")).toBe(String(DEFAULT));
    expect(handle().getAttribute("aria-valuemax")).toBe(String(DEFAULT + CHAT - CHAT_MIN_WIDTH));
    expect(panel().hasAttribute("data-side-panel-sized")).toBe(false);
  });

  it("widens with the left arrow and narrows with the right, never past the minimums of panel and chat", async () => {
    render();
    await press("ArrowLeft");
    expect(width()).toBe("440px");
    await press("ArrowRight");
    await press("ArrowRight");
    expect(width()).toBe("360px");
    await press("Home");
    expect(width()).toBe(`${SIDE_PANEL_MIN_WIDTH}px`);
    await press("End");
    expect(width()).toBe(`${SIDE_PANEL_MIN_WIDTH + CHAT - CHAT_MIN_WIDTH}px`);
  });

  it("follows a drag from the edge", async () => {
    render();
    const pointer = (type: string, clientX: number) => act(() => { handle().dispatchEvent(new PointerEvent(type, { clientX, button: 0, pointerId: 1, bubbles: true })); });
    await pointer("pointerdown", 500);
    expect(handle().hasAttribute("data-dragging"), "the edge is marked while it is dragged").toBe(true);
    expect(document.body.style.cursor, "the whole page shows the resize cursor").toBe("col-resize");
    expect(document.body.style.userSelect).toBe("none");
    await pointer("pointermove", 380);
    await pointer("pointerup", 380);
    expect(width()).toBe("520px");
    expect(handle().hasAttribute("data-dragging")).toBe(false);
    expect(document.body.style.cursor, "and lets it go when the drag ends").toBe("");
    expect(document.body.style.userSelect).toBe("");
    await pointer("pointermove", 100);
    expect(width()).toBe("520px");
  });

  it("remembers the width per kind of panel across reloads, and double-click resets it", async () => {
    render("computer");
    await press("ArrowLeft");
    expect(localStorage.getItem("openpals-side-panel-width:computer")).toBe("440");
    act(() => root.unmount());
    root = createRoot(host);
    render("computer");
    expect(width()).toBe("440px");
    act(() => root.unmount());
    root = createRoot(host);
    render("file");
    expect(width()).toBe("");
    act(() => root.unmount());
    root = createRoot(host);
    render("computer");
    await act(() => { handle().dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(width()).toBe("");
    expect(panel().hasAttribute("data-side-panel-sized")).toBe(false);
    expect(localStorage.getItem("openpals-side-panel-width:computer")).toBeNull();
  });

  it("takes a computer panel width saved under its older key, and ignores a width under the minimum", () => {
    localStorage.setItem("openpals-computer-panel-width", "640");
    localStorage.setItem("openpals-side-panel-width:file", "100");
    render("computer");
    expect(width()).toBe("640px");
    act(() => root.unmount());
    root = createRoot(host);
    render("file");
    expect(width()).toBe("");
  });
});
