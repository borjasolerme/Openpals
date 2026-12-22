// @vitest-environment happy-dom
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { SIDEBAR_WIDTH_KEY } from "@/lib/sidebar-preferences";
import { AVATARS_BELOW, SidebarResizeHandle, edgeShowsAvatars, useSidebarWidth } from "./SidebarResizeHandle";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The sidebar starts this far from the window's left edge, beside the window's rail. */
const LEFT = 36;
let host: HTMLDivElement, root: Root | null = null;
let seen: boolean[];

function Harness({ avatars: startAvatars }: { avatars: boolean }) {
  const sidebarRef = useRef<HTMLElement>(null);
  const [avatars, setAvatars] = useState(startAvatars);
  const sizing = useSidebarWidth({ simple: false, sidePanelOpen: false, sidebarRef });
  return createElement("aside", { ref: sidebarRef, "data-sidebar": "", style: { "--sidebar-width": `${sizing.width}px` } },
    createElement(SidebarResizeHandle, { sizing, sidebarRef, avatars, avatarsWidth: 80, onAvatars: (next: boolean) => { seen.push(next); setAvatars(next); } }));
}

async function mount(avatars = false) {
  root = createRoot(host);
  await act(async () => root!.render(createElement(Harness, { avatars })));
}
const sidebar = () => host.querySelector<HTMLElement>("[data-sidebar]")!;
const edge = () => host.querySelector<HTMLElement>("[data-sidebar-resize]")!;
const width = () => sidebar().style.getPropertyValue("--sidebar-width");
const pointer = (type: string, at: number) => act(async () => {
  edge().dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: LEFT + at }));
});
const key = (name: string) => act(async () => { edge().dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); });

beforeEach(() => {
  setLocale("en");
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (name: string) => saved.get(name) ?? null, setItem: (name: string, value: string) => { saved.set(name, value); } });
  seen = [];
  host = document.createElement("div");
  document.body.append(host);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const wide = this.hasAttribute("data-sidebar") ? Number.parseFloat(this.style.getPropertyValue("--sidebar-width")) || 0 : 0;
    return { left: LEFT, top: 0, width: wide, height: 800, right: LEFT + wide, bottom: 800, x: LEFT, y: 0, toJSON() {} } as DOMRect;
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a drag of the sidebar's edge", () => {
  it("is the column of avatars below its threshold, and open a little above it, so it does not flicker", () => {
    expect(edgeShowsAvatars(false, AVATARS_BELOW)).toBe(false);
    expect(edgeShowsAvatars(false, AVATARS_BELOW - 1)).toBe(true);
    expect(edgeShowsAvatars(true, AVATARS_BELOW + 5)).toBe(true);
    expect(edgeShowsAvatars(true, 221)).toBe(false);
  });

  it("narrower than the threshold, becomes the column of avatars, and the sidebar keeps the width it had for when it opens", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "320");
    await mount();
    await pointer("pointerdown", 320);
    expect(edge().hasAttribute("data-dragging"), "the edge is marked while it is dragged").toBe(true);
    expect(document.body.style.cursor, "the whole page shows the resize cursor").toBe("col-resize");
    expect(document.body.style.userSelect).toBe("none");
    await pointer("pointermove", 260);
    expect(width()).toBe("260px");
    await pointer("pointermove", 100);
    expect(seen).toEqual([true]);
    expect(width(), "back to the width it had").toBe("320px");
    await pointer("pointerup", 100);
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("320");
    expect(edge().hasAttribute("data-dragging")).toBe(false);
    expect(document.body.style.cursor, "and lets it go when the drag ends").toBe("");
    expect(document.body.style.userSelect).toBe("");
  });

  it("out of the column of avatars, opens the sidebar under the pointer, never narrower than it goes, and keeps where it is left", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "300");
    await mount(true);
    expect(edge().getAttribute("aria-valuenow"), "as avatars, the edge reports the column's width").toBe("80");
    await pointer("pointerdown", 80);
    await pointer("pointermove", AVATARS_BELOW - 10);
    expect(seen).toEqual([]);
    await pointer("pointermove", 230);
    expect(seen).toEqual([false]);
    expect(width()).toBe("240px");
    await pointer("pointermove", 250);
    expect(width()).toBe("250px");
    await pointer("pointermove", 340);
    expect(width()).toBe("340px");
    await pointer("pointerup", 340);
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("340");
  });

  it("goes back to the avatars and out again in one drag", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "320");
    await mount();
    await pointer("pointerdown", 320);
    await pointer("pointermove", 120);
    await pointer("pointermove", 230);
    expect(seen).toEqual([true, false]);
    expect(width()).toBe("240px");
    await pointer("pointerup", 230);
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("240");
  });

  it("left open, keeps the width it leaves", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "320");
    await mount();
    await pointer("pointerdown", 320);
    await pointer("pointermove", 280);
    await pointer("pointerup", 280);
    expect(seen).toEqual([]);
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("280");
  });
});

describe("the sidebar's edge from the keyboard", () => {
  it("steps narrower to the open sidebar's narrowest, then to the avatars, and the right arrow opens it again", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "256");
    await mount();
    await key("ArrowLeft");
    expect(width()).toBe("240px");
    expect(seen).toEqual([]);
    await key("ArrowLeft");
    expect(seen).toEqual([true]);
    await key("ArrowRight");
    expect(seen).toEqual([true, false]);
    expect(width()).toBe("240px");
  });

  it("goes to either end with Home and End, and back to its own width with a double click", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "256");
    await mount();
    await key("End");
    expect(width()).toBe("480px");
    await key("Home");
    expect(seen.at(-1)).toBe(true);
    await act(async () => { edge().dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(seen.at(-1)).toBe(false);
    expect(width()).toBe("320px");
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("320");
  });
});
