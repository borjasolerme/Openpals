// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bot } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/interface-mode", async (original) => ({
  ...await original<typeof import("@/lib/interface-mode")>(),
  useAdvancedMode: () => true,
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/lib/toast", async (original) => ({ ...await original<typeof import("@/lib/toast")>(), toast: vi.fn() }));
vi.mock("@/state/store", async (original) => ({ ...await original<typeof import("@/state/store")>(), api: fixture.api }));

import { toast } from "@/lib/toast";
import { mountSidebar, testBot, type MountedSidebar } from "@/testing/sidebar-dom";

const left = (id: string, extra: Partial<Bot> = {}) => testBot(id, {
  threadId: `${id}-left`, mainThreadId: `${id}-main`,
  tasks: [{ threadId: `${id}-left`, title: "Routine report", createdAt: 1, unread: true }, { threadId: `${id}-main`, title: "Main chat", createdAt: 2 }] as Bot["tasks"],
  ...extra,
});
const opened = (id: string) => ({ type: "switchTask", botId: id, threadId: `${id}-main` });

let sidebar: MountedSidebar;
const actions = () => sidebar.actions.filter((action) => action.type !== "botPatched");
const choose = async (...names: string[]) => { for (const name of names) await sidebar.click(sidebar.control(name)); };

beforeEach(() => {
  fixture.api.mockReset();
  vi.mocked(toast).mockReset();
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(async () => {
  await sidebar.unmount();
  vi.unstubAllGlobals();
});

describe("opening a bot from the sidebar's menus", () => {
  it("opens another bot behind Edit profile as its row does, and keeps the bot on screen where it is", async () => {
    sidebar = await mountSidebar({ bots: [left("scout"), left("atlas")] });
    await choose("Actions for atlas", "Edit Profile");
    expect(actions()).toEqual([opened("atlas"), { type: "toggleSettings", open: true }]);
  });

  it("opens the next bot after archiving the one on screen, and the archived one again on Undo", async () => {
    sidebar = await mountSidebar({ bots: [left("scout"), left("atlas")] });
    fixture.api.mockImplementation(async (_path: string, init: RequestInit) => ({ bot: { ...left("scout"), ...JSON.parse(String(init.body)) } }));
    await choose("Actions for scout", "Archive");
    await choose("Archive");
    await sidebar.settle();
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/scout", expect.objectContaining({ body: JSON.stringify({ hidden: true }) }));
    expect(actions()).toEqual([opened("atlas")]);
    vi.mocked(toast).mock.calls[0]![0].action!.onClick();
    await sidebar.settle();
    expect(actions()).toEqual([opened("atlas"), opened("scout")]);
  });

  it("opens a bot restored from Archived bots", async () => {
    sidebar = await mountSidebar({ bots: [left("other"), left("scout", { hidden: true }), left("atlas", { hidden: true })] });
    fixture.api.mockImplementation(async (path: string) => ({ bot: left(path.split("/").at(-1)!) }));
    await choose("New or share");
    await sidebar.click(sidebar.all('[role="menuitem"]').find((item) => item.textContent!.includes("Archived bots")));
    await sidebar.click(sidebar.all("button").filter((button) => button.textContent === "Restore").at(-1));
    await sidebar.settle();
    expect(actions()).toEqual([opened("atlas")]);
  });
});
