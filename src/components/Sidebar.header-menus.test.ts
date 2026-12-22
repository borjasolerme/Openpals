// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/interface-mode", async (original) => ({
  ...await original<typeof import("@/lib/interface-mode")>(),
  useAdvancedMode: () => true,
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));

import { unreadOnly } from "@/lib/sidebar-preferences";
import { mountSidebar, testBot, testRoom, type MountedSidebar } from "@/testing/sidebar-dom";

let sidebar: MountedSidebar;
const menu = () => sidebar.find('[role="menu"][aria-label="New or share"]');
const open = async () => {
  await sidebar.click(sidebar.control("New or share"));
  expect(menu()).not.toBeNull();
};
const escape = () => new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });

beforeEach(async () => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  sidebar = await mountSidebar({ bots: [testBot("atlas"), testBot("bea", { unread: true }), testBot("dodo")], groups: [testRoom("room")] });
});
afterEach(async () => {
  await sidebar.unmount();
  unreadOnly.set(false);
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the sidebar's + menu", () => {
  it("does not cover the window with a click-eating backdrop", async () => {
    await open();
    expect(sidebar.all(".fixed.inset-0")).toEqual([]);
  });

  it("closes on Escape and marks the Escape handled, unless an editor handled it first", async () => {
    await open();
    const handled = escape();
    handled.preventDefault();
    await sidebar.fire(document.body, handled);
    expect(menu()).not.toBeNull();
    const event = escape();
    await sidebar.fire(document.body, event);
    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(menu()).toBeNull());
  });

  it("closes on a press outside it, and not on one inside it", async () => {
    await open();
    await sidebar.fire(menu()!.querySelector("button")!, new PointerEvent("pointerdown", { bubbles: true }));
    expect(menu()).not.toBeNull();
    await sidebar.fire(document.body, new PointerEvent("pointerdown", { bubbles: true }));
    await vi.waitFor(() => expect(menu()).toBeNull());
  });

  it("is led by New chat, which opens its panel", async () => {
    await open();
    const first = menu()!.querySelector("button")!;
    expect(first.textContent).toContain("New chat");
    await sidebar.click(first);
    expect(sidebar.find('[role="dialog"]')).not.toBeNull();
  });
});

describe("Show unread only", () => {
  const toggle = async () => {
    await open();
    await sidebar.click(sidebar.control("Show unread only"));
  };

  it("keeps the unread chats and the open one, and is remembered", async () => {
    await toggle();
    expect(sidebar.items()).toEqual(["atlas", "bea"]);
    expect(unreadOnly.get()).toBe(true);
    await open();
    expect(sidebar.control("Show unread only")!.getAttribute("aria-checked")).toBe("true");
  });

  it("says so when nothing is unread, with the way back", async () => {
    await sidebar.unmount();
    sidebar = await mountSidebar({ bots: [testBot("atlas")], selectedId: "elsewhere" });
    await toggle();
    expect(sidebar.items()).toEqual([]);
    await sidebar.click(sidebar.control("Show all bots"));
    expect(sidebar.items()).toEqual(["atlas"]);
  });
});
