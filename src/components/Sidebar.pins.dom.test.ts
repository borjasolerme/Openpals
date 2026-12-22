// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/interface-mode", async (original) => ({
  ...await original<typeof import("@/lib/interface-mode")>(),
  useAdvancedMode: () => false,
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/state/store", async (original) => ({ ...await original<typeof import("@/state/store")>(), api: fixture.api }));

import { localPinOrder, pinnedCircles } from "@/lib/sidebar-preferences";
import { mountSidebar, testBot, testRoom, type MountedSidebar } from "@/testing/sidebar-dom";

const PINS_TOP = 70, LIST_TOP = 250, ROW = 58;
const TILE = { width: 86.67, height: 104 };

/** The page as the browser lays it out: three tiles to a line, then the rows. */
function boxOf(element: Element): { left: number; top: number; width: number; height: number } {
  const pin = element.closest<HTMLElement>("[data-pin]");
  if (pin) {
    const index = [...pin.parentElement!.children].indexOf(pin);
    return { left: 12 + (index % 3) * TILE.width, top: PINS_TOP + Math.floor(index / 3) * TILE.height, width: 82.67, height: 92 };
  }
  if (element.matches("[data-pin-grid]")) return { left: 12, top: PINS_TOP, width: 256, height: 92 };
  if (element.matches("[data-sidebar-pins], [data-sidebar-pin-area]")) return { left: 12, top: PINS_TOP - 6, width: 256, height: 104 };
  if (element.matches("[data-sidebar-scroll]")) return { left: 0, top: 60, width: 280, height: 680 };
  const row = element.closest<HTMLElement>("[data-sidebar-list] [data-sidebar-item]");
  if (row) return { left: 12, top: LIST_TOP + [...document.querySelectorAll("[data-sidebar-list] [data-sidebar-item]")].indexOf(row) * ROW, width: 256, height: 54 };
  return { left: 0, top: 0, width: 280, height: 800 };
}

let sidebar: MountedSidebar;
const mount = async (over: Partial<AppState>) => { sidebar = await mountSidebar({ groups: [], ...over }); };
const middle = (id: string) => {
  const { left, top, width, height } = boxOf(sidebar.item(id));
  return { x: left + width / 2, y: top + height / 2 };
};
const pointer = (type: string, target: EventTarget, { x, y }: { x: number; y: number }) =>
  sidebar.fire(target, new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y }));
const frame = () => act(async () => { await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
const grab = async (id: string) => {
  const at = middle(id);
  await pointer("pointerdown", sidebar.item(id), at);
  await pointer("pointermove", window, { x: at.x + 7, y: at.y });
};
const over = async (at: { x: number; y: number }) => {
  await pointer("pointermove", window, at);
  await frame();
};
const letGo = async (at: { x: number; y: number }) => {
  await over(at);
  await pointer("pointerup", window, at);
  await sidebar.settle();
};
const preview = () => sidebar.find("[data-sidebar-drag-preview]");
const pins = () => sidebar.all("[data-pin]").map((pin) => pin.dataset.pin);
const saved = () => fixture.api.mock.calls.filter(([path]) => path === "/api/pins" || path === "/api/bots/order").map(([path, init]) => [path, JSON.parse(init.body)]);
const spoken = () => sidebar.find('[aria-live="polite"]')!.textContent;
const key = (target: EventTarget, name: string, init: KeyboardEventInit = {}) =>
  sidebar.fire(target, new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));

const list = () => [testBot("atlas"), testBot("bea"), testBot("dodo")];
const withPins = () => [testBot("cleo"), testBot("one", { pinned: true, pinRank: 0 }), testBot("two", { pinned: true, pinRank: 1 }), testBot("three", { pinned: true, pinRank: 2 })];

beforeEach(() => {
  localStorage.clear();
  pinnedCircles.set(true);
  fixture.api.mockReset().mockResolvedValue({});
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const { left, top, width, height } = boxOf(this);
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect;
  });
  vi.spyOn(Element.prototype, "animate").mockImplementation(() => {
    const animation = { onfinish: null as (() => void) | null, cancel() { this.onfinish = null; } };
    setTimeout(() => animation.onfinish?.(), 0);
    return animation as unknown as Animation;
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return boxOf(this).height; });
});
afterEach(async () => {
  window.dispatchEvent(new PointerEvent("pointerdown"));
  await sidebar.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("dragging in the sidebar", () => {
  it("is still a click after five pixels", async () => {
    await mount({ bots: list() });
    const at = middle("bea");
    await pointer("pointerdown", sidebar.item("bea"), at);
    await pointer("pointermove", window, { x: at.x + 3, y: at.y + 4 });
    expect(preview()).toBeNull();
    await pointer("pointerup", window, at);
    await sidebar.click(sidebar.item("bea"));
    expect(sidebar.actions).toEqual([{ type: "select", id: "bea" }]);
  });

  it("pins the first bot in the zone that opens for it, and does not open the chat", async () => {
    await mount({ bots: list() });
    expect(sidebar.find('[data-sidebar-pins="empty"]')).toBeNull();
    await grab("bea");
    expect(sidebar.find('[data-sidebar-pins="empty"]')).not.toBeNull();
    expect(sidebar.item("bea").parentElement!.className).toContain("opacity-50");
    expect(preview()!.textContent).toContain("bea");
    await over({ x: 140, y: PINS_TOP + 40 });
    const row = sidebar.item("bea");
    await pointer("pointerup", window, { x: 140, y: PINS_TOP + 40 });
    await sidebar.click(row);
    await sidebar.settle();
    expect(saved()).toEqual([["/api/pins", { pinned: ["bea"], unpinned: [] }]]);
    expect(pins()).toEqual(["bea"]);
    expect(sidebar.actions.map((action) => action.type)).toEqual(["pinsArranged"]);
    expect(spoken()).toBe("bea pinned at position 1 of 1.");
    expect(preview()).toBeNull();
  });

  it("makes room among the pins where the row would land, and takes it back when the row leaves", async () => {
    await mount({ bots: withPins() });
    await grab("cleo");
    await over({ x: 12 + TILE.width + 20, y: PINS_TOP + 40 });
    expect(pins()).toEqual(["one", "cleo", "two", "three"]);
    expect(sidebar.find('[data-pin="cleo"]')!.className).toContain("invisible");
    await over({ x: 600, y: 400 });
    expect(pins()).toEqual(["one", "two", "three"]);
    await letGo({ x: 12 + TILE.width + 20, y: PINS_TOP + 40 });
    expect(saved()).toEqual([["/api/pins", { pinned: ["one", "cleo", "two", "three"], unpinned: [] }]]);
  });

  it("reorders the pins", async () => {
    await mount({ bots: withPins() });
    await grab("three");
    await letGo({ x: 30, y: PINS_TOP + 40 });
    expect(pins()).toEqual(["three", "one", "two"]);
    expect(saved()).toEqual([["/api/pins", { pinned: ["three", "one", "two"], unpinned: [] }]]);
    expect(spoken()).toBe("three moved to position 1 of 3");
  });

  it("unpins a tile let go over the list, the last one too", async () => {
    await mount({ bots: [testBot("cleo"), testBot("one", { pinned: true, pinRank: 0 })] });
    await grab("one");
    await over({ x: 140, y: LIST_TOP + 200 });
    expect(sidebar.find("[data-sidebar-list]")!.className).toContain("bg-fill");
    await letGo({ x: 140, y: LIST_TOP + 200 });
    expect(saved()).toEqual([["/api/pins", { pinned: [], unpinned: ["one"] }]]);
    expect(pins()).toEqual([]);
    expect(sidebar.items()).toEqual(["cleo", "one"]);
  });

  it("keeps a tile's place empty while it is held over the list, and fades its row in once it is let go there", async () => {
    await mount({ bots: withPins() });
    await grab("two");
    await over({ x: 140, y: LIST_TOP + 200 });
    expect(pins()).toEqual(["one", "two", "three"]);
    expect(sidebar.find('[data-pin="two"]')!.className).toContain("invisible");
    const moves = vi.mocked(Element.prototype.animate);
    moves.mockClear();
    await pointer("pointerup", window, { x: 140, y: LIST_TOP + 200 });
    expect(preview(), "nothing flies back").toBeNull();
    const faded = moves.mock.contexts.filter((_, call) => JSON.stringify(moves.mock.calls[call]![0]) === '{"opacity":[0,1]}');
    expect(faded).toEqual([sidebar.item("two").parentElement]);
    await sidebar.settle();
  });

  it("swallows the click that ends an escaped drag, and no other when that press was cancelled", async () => {
    await mount({ bots: withPins() });
    const at = { x: 30, y: PINS_TOP + 40 };
    const escape = async () => {
      await grab("two");
      await key(window, "Escape");
    };
    await escape();
    await pointer("pointerup", window, at);
    await sidebar.click(sidebar.item("one"));
    expect(sidebar.actions).toEqual([]);
    await sidebar.settle();
    await escape();
    await pointer("pointercancel", window, at);
    await pointer("pointerup", window, at);
    await sidebar.click(sidebar.item("one"));
    expect(sidebar.actions).toEqual([{ type: "select", id: "one" }]);
  });

  it("moves a row in the list, with the line where it lands", async () => {
    await mount({ bots: list() });
    await grab("atlas");
    await over({ x: 140, y: LIST_TOP + 2 * ROW + 40 });
    expect(sidebar.item("dodo").closest("[data-bot-drop]")!.getAttribute("data-bot-drop")).toBe("after");
    await letGo({ x: 140, y: LIST_TOP + 2 * ROW + 40 });
    expect(saved()).toEqual([["/api/bots/order", { botIds: ["bea", "dodo", "atlas"] }]]);
    expect(sidebar.items()).toEqual(["bea", "dodo", "atlas"]);
  });

  it("puts everything back on Escape and when let go nowhere", async () => {
    await mount({ bots: withPins() });
    for (const id of ["cleo", "two"]) {
      await grab(id);
      await over({ x: 30, y: PINS_TOP + 40 });
      await key(window, "Escape");
      await sidebar.settle();
      expect(pins()).toEqual(["one", "two", "three"]);
      expect(preview()).toBeNull();
      await pointer("pointerup", window, { x: 30, y: PINS_TOP + 40 });
      await grab(id);
      await letGo({ x: 900, y: 900 });
      expect(pins()).toEqual(["one", "two", "three"]);
    }
    expect(saved()).toEqual([]);
    expect(sidebar.actions).toEqual([]);
  });

  it("ends when the bot is deleted elsewhere, and goes on when a message arrives", async () => {
    await mount({ bots: withPins() });
    await grab("two");
    await sidebar.dispatch({ type: "messageAdded", threadId: "one-thread", message: { id: "m", role: "bot", kind: "text", text: "Hi", at: 1 } });
    await over({ x: 30, y: PINS_TOP + 40 });
    expect(preview()).not.toBeNull();
    expect(pins()).toEqual(["two", "one", "three"]);
    await sidebar.dispatch({ type: "deleteBot", botId: "two" });
    await frame();
    expect(preview()).toBeNull();
    expect(pins()).toEqual(["one", "three"]);
  });

  it("goes back with the error when the server refuses", async () => {
    fixture.api.mockRejectedValue(new Error("Not now"));
    await mount({ bots: withPins() });
    await grab("three");
    await letGo({ x: 30, y: PINS_TOP + 40 });
    expect(pins()).toEqual(["one", "two", "three"]);
    expect(sidebar.actions.at(-1)).toEqual({ type: "error", message: "Not now" });
  });

  it("does not start while searching or on a phone's tap", async () => {
    await mount({ bots: list() });
    const at = middle("bea");
    await sidebar.fire(sidebar.item("bea"), new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1, pointerType: "touch", clientX: at.x, clientY: at.y }));
    await pointer("pointermove", window, { x: at.x, y: at.y + 40 });
    expect(preview()).toBeNull();
  });

  it("takes a new press right after a drag as a click", async () => {
    await mount({ bots: list() });
    await grab("bea");
    await letGo({ x: 140, y: PINS_TOP + 40 });
    await pointer("pointerdown", sidebar.item("dodo"), middle("dodo"));
    await pointer("pointerup", window, middle("dodo"));
    await sidebar.click(sidebar.item("dodo"));
    expect(sidebar.actions.at(-1)).toEqual({ type: "select", id: "dodo" });
  });
});

describe("the pins without a pointer", () => {
  it("moves a tile with Alt+arrows, up to either end, and keeps the focus on it", async () => {
    await mount({ bots: withPins(), groups: [testRoom("room", { pinned: true, pinRank: 3 })] });
    await key(sidebar.item("one"), "ArrowRight", { altKey: true });
    expect(pins()).toEqual(["two", "one", "three", "room"]);
    expect(spoken()).toBe("one moved to position 2 of 4");
    await key(sidebar.item("two"), "ArrowUp", { altKey: true });
    expect(pins()).toEqual(["two", "one", "three", "room"]);
    await key(sidebar.item("room"), "ArrowUp", { altKey: true });
    expect(pins()).toEqual(["two", "one", "room", "three"]);
    await frame();
    expect(document.activeElement).toBe(sidebar.item("room"));
  });

  it("pins and unpins a room from its menu", async () => {
    await mount({ bots: list(), groups: [testRoom("room")] });
    const menu = async (name: string) => {
      await sidebar.fire(sidebar.item("room"), new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      await sidebar.click(sidebar.control(name));
    };
    await menu("Pin");
    expect(pins()).toEqual(["room"]);
    await menu("Unpin");
    expect(pins()).toEqual([]);
  });

  it("renames a tile in place on a double click", async () => {
    await mount({ bots: withPins() });
    await sidebar.fire(sidebar.item("one"), new MouseEvent("dblclick", { bubbles: true }));
    const field = sidebar.item("one").querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "First");
    await sidebar.fire(field, new Event("input", { bubbles: true }));
    await key(field, "Enter");
    expect(sidebar.actions).toEqual([{ type: "updateBot", botId: "one", patch: { name: "First" } }]);
  });
});

describe("the order this browser alone kept", () => {
  const KEY = "openpals.pinnedCircleOrder.v1";
  const unranked = () => [testBot("one", { pinned: true }), testBot("two", { pinned: true })];

  it("goes to the server once, then is forgotten", async () => {
    localStorage.setItem(KEY, JSON.stringify(["two", "gone", "one"]));
    await mount({ bots: unranked() });
    await sidebar.settle();
    expect(saved()).toEqual([["/api/pins", { pinned: ["two", "one"], unpinned: [] }]]);
    expect(pins()).toEqual(["two", "one"]);
    expect(localPinOrder()).toEqual([]);
  });

  it("gives way to an order the server already has", async () => {
    localStorage.setItem(KEY, JSON.stringify(["three", "one"]));
    await mount({ bots: withPins() });
    expect(saved()).toEqual([]);
    expect(localPinOrder()).toEqual([]);
  });
});
