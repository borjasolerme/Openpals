// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ advanced: false }));
vi.mock("@/lib/interface-mode", async (original) => ({
  ...await original<typeof import("@/lib/interface-mode")>(),
  useAdvancedMode: () => fixture.advanced,
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));

import { BOTS_SECTION_ID, CHANNELS_SECTION_ID, PINNED_SECTION_ID } from "@/lib/sidebar-layout";
import {
  SIDEBAR_COLLAPSED_SECTIONS_KEY, SIDEBAR_DENSITY_KEY, SIDEBAR_SECTION_ORDER_KEY, SIDEBAR_WIDTH_KEY, SIMPLE_SIDEBAR_SECTION_ORDER_KEY,
  SIMPLE_SIDEBAR_WIDTH_KEY, pinnedCircles, setSidebarDensity, universalPins,
} from "@/lib/sidebar-preferences";
import { mountSidebar, testBot, testRoom, type MountedSidebar } from "@/testing/sidebar-dom";

let sidebar: MountedSidebar;
const resize = (width: number) => (window as unknown as { happyDOM: { setViewport(size: { width: number }): void } }).happyDOM.setViewport({ width });
const base = (): Partial<AppState> => ({ bots: [testBot("atlas"), testBot("bea"), testBot("dodo")], groups: [testRoom("room", { name: "Launch room" })] });
const mount = async (over: Partial<AppState> = {}, props: { collapseToIcons?: boolean } = {}) => { sidebar = await mountSidebar({ ...base(), ...over }, props); };
const again = async (over: Partial<AppState> = {}, props: { collapseToIcons?: boolean } = {}) => {
  await sidebar.unmount();
  await mount(over, props);
};
const root = () => sidebar.find("[data-sidebar]")!;
const sections = () => sidebar.all("[data-sidebar-section-id]").map((section) => section.dataset.sidebarSectionId);
const headings = () => sidebar.all("[data-section]").map((heading) => heading.dataset.section);
const edge = () => sidebar.find("[data-sidebar-resize]");
const width = () => root().style.getPropertyValue("--sidebar-width");
const pinned = () => sidebar.all("[data-sidebar-pins] [data-sidebar-item]").map((tile) => tile.dataset.sidebarItem);
const key = (target: EventTarget, name: string, init: KeyboardEventInit = {}) =>
  sidebar.fire(target, new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
const type = async (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  await sidebar.fire(input, new Event("input", { bubbles: true }));
};

beforeEach(() => {
  localStorage.clear();
  fixture.advanced = false;
  resize(1280);
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(async () => {
  await sidebar.unmount();
  setSidebarDensity("comfortable");
  pinnedCircles.set(false);
  universalPins.set(false);
  vi.unstubAllGlobals();
});

describe("Simple-mode sidebar layout", () => {
  it("lists every bot in one flat list with no heading, then group chats under a quiet heading with no number", async () => {
    await mount();
    expect(sections()).toEqual([BOTS_SECTION_ID, CHANNELS_SECTION_ID]);
    expect(sidebar.items()).toEqual(["atlas", "bea", "dodo", "room"]);
    expect(headings()).toEqual(["Group chats"]);
    expect(sidebar.find("[data-section]")!.textContent).toBe("Group chats");
  });

  it.each([false, true])("shows what is pinned as tiles above the list when asked to, with no heading of its own (advanced: %s)", async (advanced) => {
    fixture.advanced = advanced;
    pinnedCircles.set(true);
    await mount({ bots: [testBot("cleo"), testBot("atlas", { pinned: true, pinRank: 1 }), testBot("bea")], groups: [testRoom("room", { pinned: true, pinRank: 0 })] });
    expect(sidebar.find('[data-sidebar-pins="grid"]')).not.toBeNull();
    expect(pinned()).toEqual(["room", "atlas"]);
    expect(headings()).not.toContain("Pinned");
    expect(sections()).not.toContain(PINNED_SECTION_ID);
    expect(sidebar.items()).toEqual(["room", "atlas", "cleo", "bea"]);
  });

  it("lists them as rows like the rest, under Pinned", async () => {
    await mount({ bots: [testBot("cleo"), testBot("atlas", { pinned: true })] });
    expect(sections()).toContain(PINNED_SECTION_ID);
    expect(headings()).toContain("Pinned");
    expect(sidebar.find('[data-sidebar-pins="column"] [data-sidebar-item="atlas"]')).not.toBeNull();
  });

  it.each([false, true])("keeps the pins still above the scrolling list when asked to, in both modes (advanced: %s)", async (advanced) => {
    fixture.advanced = advanced;
    universalPins.set(true);
    await mount({ bots: [testBot("cleo"), testBot("atlas", { pinned: true })] });
    expect(sidebar.find('[data-sidebar-universal-pins] [data-sidebar-item="atlas"]')).not.toBeNull();
    expect(sidebar.find('[data-sidebar-scroll] [data-sidebar-item="atlas"]')).toBeNull();
  });

  it("keeps Advanced's headings and order", async () => {
    fixture.advanced = true;
    await mount();
    expect(sections()).toEqual([CHANNELS_SECTION_ID, BOTS_SECTION_ID]);
    expect(headings()).toEqual(["Group chats", "Bots", "Tools"]);
  });

  it("moves group chats above the bots, which then get their own heading, and leaves Advanced's order alone", async () => {
    await mount();
    await key(sidebar.find('[data-section="Group chats"] button')!, "ArrowUp", { altKey: true });
    expect(sections()).toEqual([CHANNELS_SECTION_ID, BOTS_SECTION_ID]);
    expect(headings()).toEqual(["Group chats", "Bots"]);
    expect(localStorage.getItem(SIDEBAR_SECTION_ORDER_KEY)).toBeNull();
    expect(JSON.parse(localStorage.getItem(SIMPLE_SIDEBAR_SECTION_ORDER_KEY)!)).toEqual([CHANNELS_SECTION_ID, BOTS_SECTION_ID]);
  });

  it("never hides the heading-less bots behind a collapse saved in Advanced", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_SECTIONS_KEY, JSON.stringify([BOTS_SECTION_ID, CHANNELS_SECTION_ID]));
    await mount();
    expect(sidebar.items()).toEqual(["atlas", "bea", "dodo"]);
    expect(sidebar.find('[data-section="Group chats"] button')!.getAttribute("aria-expanded")).toBe("false");
  });

  it("toggles a search pill from the round search button, and closing it clears the filter", async () => {
    const input = () => sidebar.find('[data-sidebar] input') as HTMLInputElement | null;
    const toggle = () => sidebar.find("[data-sidebar-search-toggle]");
    await mount();
    expect(input()).toBeNull();
    await sidebar.click(toggle());
    await type(input()!, "béa");
    expect(sidebar.items(), "accents do not matter").toEqual(["bea"]);
    await sidebar.click(toggle());
    expect(input()).toBeNull();
    expect(sidebar.items()).toHaveLength(4);
  });

  it("opens at 280px in Simple and 320px in Advanced, each remembering its own resized width", async () => {
    await mount();
    expect(width()).toBe("280px");
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "360");
    localStorage.setItem(SIMPLE_SIDEBAR_WIDTH_KEY, "300");
    await again();
    expect(width()).toBe("300px");
    expect(edge()!.getAttribute("aria-valuenow")).toBe("300");
    fixture.advanced = true;
    await again();
    expect(width()).toBe("360px");
    localStorage.removeItem(SIDEBAR_WIDTH_KEY);
    await again();
    expect(width()).toBe("320px");
  });

  it("becomes a rail from its edge, keeping the Simple order with a hairline between sections, and opens again from it", async () => {
    await mount();
    await key(edge()!, "Home");
    expect(localStorage.getItem(SIDEBAR_DENSITY_KEY)).toBe("avatars");
    expect(root().className).toContain("w-22");
    expect(sections()).toEqual([BOTS_SECTION_ID, CHANNELS_SECTION_ID]);
    expect(headings()).toEqual([]);
    expect(sidebar.all("[data-sidebar-rail-separator]")).toHaveLength(1);
    expect(edge()!.getAttribute("aria-valuenow")).toBe("88");
    await key(edge()!, "ArrowRight");
    expect(localStorage.getItem(SIDEBAR_DENSITY_KEY)).toBe("comfortable");
    expect(sidebar.find("[data-sidebar-rail-footer]")).toBeNull();
  });

  it("is the rail while the window leaves the chat too little, without forgetting it was open, and opens as wide as fits", async () => {
    localStorage.setItem(SIMPLE_SIDEBAR_WIDTH_KEY, "400");
    resize(800);
    await mount();
    expect(root().className).toContain("w-22");
    expect(localStorage.getItem(SIDEBAR_DENSITY_KEY)).toBeNull();
    await key(edge()!, "ArrowRight");
    expect(root().className).not.toContain("w-22");
    expect(width()).toBe("376px");
  });

  it("opens the + menu beside the rail", async () => {
    setSidebarDensity("icons");
    await mount();
    await sidebar.click(sidebar.control("New or share"));
    const menu = sidebar.find('[role="menu"]')!;
    expect(menu.className).toContain("left-full");
    expect(sidebar.control("New chat"), "a new conversation starts from the bot panel").toBeUndefined();
    for (const name of ["New bot", "New group chat", "Templates"]) expect(sidebar.control(name), name).toBeDefined();
  });

  it("makes a bot at once from the + menu", async () => {
    await mount();
    await sidebar.click(sidebar.control("New or share"));
    await sidebar.click(sidebar.control("New bot"));
    expect(sidebar.actions).toEqual([{ type: "newBot" }]);
  });

  it("stays the rail, with no edge to drag, while a side panel holds it collapsed", async () => {
    await mount({}, { collapseToIcons: true });
    expect(edge()).toBeNull();
    expect(sidebar.find("[data-sidebar-rail-footer]")).not.toBeNull();
  });
});
