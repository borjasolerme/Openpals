// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/interface-mode", async (original) => ({
  ...await original<typeof import("@/lib/interface-mode")>(),
  useAdvancedMode: () => false,
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/lib/keyboard-shortcuts", async (original) => ({ ...await original<typeof import("@/lib/keyboard-shortcuts")>(), isMacPlatform: () => true }));

import { setDraft } from "@/lib/drafts";
import { pinnedCircles, setSidebarDensity } from "@/lib/sidebar-preferences";
import { mountSidebar, testBot, testRoom, type MountedSidebar } from "@/testing/sidebar-dom";
import type { Bot } from "@/state/store-types";

let sidebar: MountedSidebar;
const said = (id: string, text: string, extra: Partial<Bot> = {}) =>
  testBot(id, { messages: [{ id: `${id}-m`, role: "bot", kind: "text", text, at: 1 }] as Bot["messages"], ...extra });
const mount = async () => {
  sidebar = await mountSidebar({
    selectedId: "atlas",
    bots: [said("atlas", "Done."), said("bea", "Shipped it."), said("one", "First pin", { pinned: true, pinRank: 0 }), said("two", "Second pin", { pinned: true, pinRank: 1 })],
    groups: [testRoom("room")],
  });
};
const key = async (type: "keydown" | "keyup", name: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) => {
  const event = new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true, ...init });
  await sidebar.fire(target, event);
  return event;
};
const opened = () => sidebar.actions.filter((action) => action.type === "select").map((action) => (action as { id: string }).id);

beforeEach(() => {
  pinnedCircles.set(true);
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(async () => {
  await sidebar.unmount();
  setSidebarDensity("comfortable");
  pinnedCircles.set(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the arrow keys in the list", () => {
  it("go across and down the tiles, then through the rows, without opening anything", async () => {
    await mount();
    const focus = () => (document.activeElement as HTMLElement).dataset.sidebarItem;
    sidebar.item("one").focus();
    const press = async (name: string) => { await key("keydown", name, {}, document.activeElement!); return focus(); };
    expect(await press("ArrowRight")).toBe("two");
    expect(await press("ArrowLeft")).toBe("one");
    expect(await press("ArrowDown")).toBe("atlas");
    expect(await press("ArrowDown")).toBe("bea");
    expect(await press("End")).toBe("room");
    expect(await press("ArrowUp")).toBe("bea");
    expect(await press("Home")).toBe("one");
    expect(sidebar.actions).toEqual([]);
  });
});

describe("Ctrl+Tab", () => {
  const tab = (init: KeyboardEventInit = {}) => key("keydown", "Tab", { ctrlKey: true, ...init });

  it("goes through the list in the order shown and opens the chat it stopped at when Ctrl goes up", async () => {
    await mount();
    expect((await tab()).defaultPrevented).toBe(true);
    await tab();
    expect(opened()).toEqual([]);
    await key("keyup", "Control");
    expect(opened()).toEqual(["room"]);
    await tab({ shiftKey: true });
    await key("keyup", "Control");
    expect(opened()).toEqual(["room", "bea"]);
  });

  it("wraps, and opens nothing on Escape or back where it began", async () => {
    await mount();
    await tab();
    await key("keydown", "Escape");
    await key("keyup", "Control");
    for (let step = 0; step < 5; step++) await tab();
    await key("keyup", "Control");
    expect(opened()).toEqual([]);
  });

  it("leaves the keys to a dialog on top", async () => {
    await mount();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    const { defaultPrevented } = await tab();
    dialog.remove();
    expect(defaultPrevented).toBe(false);
  });
});

describe("back and forward", () => {
  it("go through the chats visited, over one that is gone", async () => {
    await mount();
    await sidebar.click(sidebar.item("bea"));
    await sidebar.click(sidebar.item("room"));
    await sidebar.dispatch({ type: "deleteBot", botId: "bea" });
    await key("keydown", "[", { metaKey: true });
    expect(sidebar.state().selectedId).toBe("atlas");
    await key("keydown", "]", { metaKey: true });
    expect(sidebar.state().selectedId).toBe("room");
    await sidebar.fire(window, new MouseEvent("mouseup", { button: 3, bubbles: true, cancelable: true }));
    expect(sidebar.state().selectedId).toBe("atlas");
  });
});

describe("the other shortcuts", () => {
  it("⌘⇧N starts a group chat", async () => {
    await mount();
    expect(sidebar.find('[role="dialog"]')).toBeNull();
    await key("keydown", "N", { metaKey: true, shiftKey: true });
    expect(sidebar.find('[role="dialog"]')).not.toBeNull();
  });

  it("holding ⌘ numbers the bots in the order shown, until another key or letting go", async () => {
    await mount();
    vi.useFakeTimers();
    const numbers = () => sidebar.all("kbd").map((cap) => cap.textContent);
    await key("keydown", "Meta", { metaKey: true });
    expect(numbers()).toEqual([]);
    await act(async () => vi.advanceTimersByTime(600));
    expect(sidebar.item("one").querySelector("kbd")?.textContent).toMatch(/1$/);
    expect(numbers()).toHaveLength(4);
    await key("keydown", "2", { metaKey: true });
    expect(numbers()).toEqual([]);
  });
});

describe("the card beside a tile", () => {
  const card = () => sidebar.find("[data-sidebar-peek-card]");
  const rest = async (id: string) => {
    await sidebar.fire(sidebar.item(id), new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    await act(async () => vi.advanceTimersByTime(300));
  };

  it("shows the last message of a tile or rail avatar the pointer rests on, not of a row that has it already", async () => {
    await mount();
    vi.useFakeTimers();
    await rest("bea");
    expect(card()).toBeNull();
    await rest("two");
    expect(card()!.textContent).toBe("twoSecond pin");
    expect(sidebar.item("two").getAttribute("title")).toBeNull();
    await sidebar.fire(sidebar.item("two"), new PointerEvent("pointerdown", { bubbles: true, button: 2 }));
    expect(card()).toBeNull();
    await act(async () => setSidebarDensity("icons"));
    await rest("bea");
    expect(card()!.textContent).toBe("beaShipped it.");
  });
});

describe("a row's last line", () => {
  it("is what is written and unsent, except in the open chat, and what the bot waits for before anything else", async () => {
    await mount();
    await act(async () => { for (const id of ["atlas", "bea"]) setDraft(localStorage, `bot:${id}:${id}-thread`, "half a\nthought"); });
    expect(sidebar.item("bea").textContent).toContain("Draft: half a thought");
    expect(sidebar.item("atlas").textContent).toContain("Done.");
    const ask = { id: "ask", role: "bot", kind: "options", text: "", at: 2, card: { title: "Which plan?", options: [] } } as unknown as Bot["messages"][number];
    await sidebar.dispatch({ type: "messageAdded", threadId: "bea-thread", message: ask });
    await sidebar.dispatch({ type: "botPatched", bot: { ...sidebar.state().bots.find((bot) => bot.id === "bea")!, activity: "waiting-on-you" } });
    expect(sidebar.item("bea").textContent).toContain("Waiting for you: Which plan?");
    await act(async () => { for (const id of ["atlas", "bea"]) setDraft(localStorage, `bot:${id}:${id}-thread`, ""); });
  });

  it("stands for a bot being made at the top of the list", async () => {
    await mount();
    await sidebar.dispatch({ type: "botCreationPending", on: true });
    expect(sidebar.find("[data-sidebar-list]")!.textContent).toContain("Creating");
  });
});
