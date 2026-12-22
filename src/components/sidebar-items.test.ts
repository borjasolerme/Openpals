import { describe, expect, it } from "vitest";
import type { Bot, Group } from "@/state/store-types";
import { sidebarItems } from "./sidebar-items";

const bot = (id: string, extra: Partial<Bot> = {}) => ({ id, name: id, title: "", threadId: id, messages: [], ...extra }) as unknown as Bot;
const room = (id: string, extra: Partial<Group> = {}) => ({ id, name: id, threadId: id, messages: [], memberIds: [], unread: false, ...extra }) as unknown as Group;
const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);
const show = (state: { bots?: Bot[]; groups?: Group[]; selectedId?: string }, asked: { query?: string; unreadOnly?: boolean } = {}) =>
  sidebarItems({ bots: [], groups: [], instances: [], pendingQueued: {}, selectedId: "", ...state }, { query: "", unreadOnly: false, advanced: false, ...asked });

describe("what the sidebar lists", () => {
  it("puts pinned bots and rooms together in their saved order, those without one last, and never a hidden bot", () => {
    const items = show({
      bots: [bot("late", { pinned: true }), bot("plain"), bot("second", { pinned: true, pinRank: 1 }), bot("gone", { pinned: true, hidden: true })],
      groups: [room("first", { pinned: true, pinRank: 0 }), room("launch"), room("dm", { dm: true } as Partial<Group>)],
    });
    expect(ids(items.pins)).toEqual(["first", "second", "late"]);
    expect(ids(items.bots)).toEqual(["plain"]);
    expect(ids(items.rooms)).toEqual(["launch"]);
    expect(ids(items.botChats)).toEqual(["dm"]);
  });

  it("lists bots as they arrive, with the active ones first and the saved order untouched", () => {
    const items = show({ bots: [bot("zed"), bot("yak", { busy: true }), bot("amy")] });
    expect(ids(items.saved)).toEqual(["zed", "yak", "amy"]);
    expect(ids(items.bots)).toEqual(["yak", "zed", "amy"]);
  });

  it("finds by every word, without accents, in names, roles and thread titles", () => {
    const state = {
      bots: [bot("Zoé", { title: "Design lead" }), bot("Max", { pinned: true })],
      groups: [room("Launch", { tasks: [{ threadId: "t", title: "Página nueva", createdAt: 1 }] } as Partial<Group>)],
    };
    expect(ids(show(state, { query: "lead zoe" }).bots)).toEqual(["Zoé"]);
    expect(ids(show(state, { query: "pagina" }).rooms)).toEqual(["Launch"]);
    expect(ids(show(state, { query: "max" }).pins)).toEqual(["Max"]);
    expect(show(state, { query: "nobody" }).empty).toBe(true);
  });

  it("keeps only unread chats and the open one when asked, except while searching", () => {
    const state = { bots: [bot("open"), bot("read"), bot("new", { unread: true })], groups: [room("quiet"), room("loud", { unread: true })], selectedId: "open" };
    const items = show(state, { unreadOnly: true });
    expect(ids(items.bots)).toEqual(["open", "new"]);
    expect(ids(items.rooms)).toEqual(["loud"]);
    expect(ids(show(state, { unreadOnly: true, query: "read" }).bots)).toEqual(["read"]);
  });
});
