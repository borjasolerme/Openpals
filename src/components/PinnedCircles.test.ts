import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { initialState } from "@/state/store";
import type { Bot } from "@/state/store-types";
import type { BotAvatarCrop } from "../../shared/bot-avatar";

vi.mock("@/lib/interface-mode", async (original) => ({
  ...await original<typeof import("@/lib/interface-mode")>(),
  useAdvancedMode: () => true,
}));
vi.mock("./DesktopCapabilities", () => ({
  useDesktopCapabilities: () => ({}),
}));

import type { SidebarDrag } from "@/lib/sidebar-drag-session";
import { PinnedArea, PinnedBotCircle } from "./PinnedCircles";
import { botRowProps } from "./SidebarBotRow";

const bot = (overrides: Partial<Bot> = {}): Bot => ({
  id: "atlas",
  threadId: "thread-atlas",
  name: "Atlas",
  title: "",
  description: "",
  notifications: true,
  color: "green",
  unread: false,
  pinned: true,
  modelSelection: { instanceId: "claude", model: "test" },
  messages: [],
  ...overrides,
});

const row = (candidate: Bot, selectedId = initialState.selectedId) =>
  botRowProps({ ...initialState, selectedId, activeView: "chat" }, vi.fn(), candidate, { density: "comfortable", onMenu: vi.fn() });

function renderCircle(candidate: Bot, selected = false) {
  return renderToStaticMarkup(createElement(PinnedBotCircle, row(candidate, selected ? candidate.id : initialState.selectedId)));
}

describe("a pinned tile's avatar", () => {
  it.each([["circle", "50%"], ["rounded", "22%"], ["square", "0"]] as const)("keeps a %s crop", (avatarCrop: BotAvatarCrop, radius) => {
    const markup = renderCircle(bot({ avatarCrop, avatarUrl: "/api/attachments/cat.webp" }));
    expect(markup).toMatch(new RegExp(`border-radius:${radius}`));
    expect(markup).not.toContain("rounded-full");
  });

  it("marks the open bot on the tile, not around the avatar", () => {
    const markup = renderCircle(bot(), true);
    expect(markup).toContain('aria-current="page"');
    expect(markup).not.toContain("ring-accent");
  });
});

describe("a pinned circle", () => {
  it("opens the bot's one chat, with no thread list or way to start another", () => {
    const atlas = bot({
      tasks: [
        { threadId: "thread-atlas", title: "Current", createdAt: 2 },
        { threadId: "thread-earlier", title: "Earlier", createdAt: 1 },
      ] as Bot["tasks"],
    });
    const markup = renderCircle(atlas);
    expect(markup).not.toContain("Expand Atlas threads");
    expect(markup).not.toContain("data-sidebar-thread-row");
    expect(markup).not.toContain("New thread");
  });
});

describe("a pinned tile", () => {
  it("opens the bot's main thread and says its state in its name", () => {
    const markup = renderCircle(bot({ unread: true, title: "Developer" }));
    expect(markup).toContain('role="button"');
    expect(markup).toMatch(/aria-label="Atlas[^"]*Unread/);
    expect(markup).toContain('data-unread=""');
  });

  it("shows the shortcut's number in place of the unread dot", () => {
    const markup = renderToStaticMarkup(createElement(PinnedBotCircle, { ...row(bot({ unread: true })), shortcut: 3 }));
    expect(markup).toMatch(/<kbd[^>]*>[^<]*3|>3</);
    expect(markup).not.toContain("unread-dot");
  });

  it.each([
    [{ activity: "waiting-on-you", unread: true, busy: true }, "waiting-dot"],
    [{ unread: true, busy: true, avatarUrl: "/api/attachments/cat.webp", avatarCrop: "circle" }, "unread-dot"],
    [{ busy: true, avatarUrl: "/api/attachments/cat.webp", avatarCrop: "circle" }, "working-dot"],
    [{ busy: true }, null],
    [{}, null],
  ] as [Partial<Bot>, string | null][])("has one dot at most, for the most pressing state, and none for a mascot at work (%o)", (over, dot) => {
    expect([...renderCircle(bot(over)).matchAll(/data-testid="([a-z-]+-dot)"/g)].map((match) => match[1])).toEqual(dot ? [dot] : []);
  });

  it("offers Alt+arrows only when it can be moved", () => {
    expect(renderCircle(bot())).not.toContain("aria-keyshortcuts");
    expect(renderToStaticMarkup(createElement(PinnedBotCircle, { ...row(bot()), movable: true }))).toContain('aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"');
  });
});

describe("the pins", () => {
  const area = (ids: string[], drag: SidebarDrag | null, column = false) =>
    renderToStaticMarkup(createElement(PinnedArea, { ids, drag, column, enabled: true, draw: (id) => id }));
  const order = (markup: string) => [...markup.matchAll(/data-pin="([^"]+)"/g)].map((match) => match[1]);
  const over = (index: number, from: "pins" | "list" = "list"): SidebarDrag => ({ source: { id: "new", from }, target: { zone: "pins", index }, landing: false });

  it("are a grid of tiles, or one column", () => {
    expect(area(["a", "b"], null)).toContain('data-sidebar-pins="grid"');
    expect(area(["a", "b"], null, true)).toContain('data-sidebar-pins="column"');
  });

  it("leave a gap where the row over them would land", () => {
    expect(order(area(["a", "b"], over(1)))).toEqual(["a", "new", "b"]);
    expect(order(area(["a", "new", "b"], over(0, "pins")))).toEqual(["new", "a", "b"]);
    expect(order(area(["a", "b"], { ...over(1), landing: true }))).toEqual(["a", "b"]);
  });

  it("keep the place of a tile held over the list", () => {
    const markup = area(["a", "new"], { source: { id: "new", from: "pins" }, target: { zone: "list" }, landing: false });
    expect(order(markup)).toEqual(["a", "new"]);
    expect(markup).toMatch(/data-pin="new" class="[^"]*\binvisible\b/);
  });

  it("open a place to drop on only while a row is dragged", () => {
    expect(area([], null)).not.toContain("data-sidebar-pins");
    expect(area([], over(0))).toContain('data-sidebar-pins="empty"');
    expect(area([], over(0))).toContain("Drag here to pin");
    expect(area([], null)).toContain("inert");
  });
});

afterEach(() => {
  initialState.selectedId = "";
  initialState.activeView = "chat";
});
