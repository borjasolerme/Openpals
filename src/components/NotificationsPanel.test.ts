import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialState, StoreContext } from "@/state/store";
import type { Bot } from "@/state/store-types";
import type { NotificationLogEntry } from "../../shared/notification";
import { earlierItems, NotificationsPanel, postNotificationRead } from "./NotificationsPanel";

describe("a row stored before notifications spoke plain text", () => {
  const scout: Bot = { id: "scout", threadId: "main", name: "Scout", title: "", description: "", notifications: true, color: "green", unread: false, modelSelection: { instanceId: "fake", model: "m" }, messages: [], tasks: [] };
  it("shows its Markdown as the readable line", () => {
    const state = { ...initialState, bots: [scout], notifications: [{ id: "n1", at: 1, read: true, kind: "done" as const, botId: "scout", botName: "Scout", threadId: "main", title: "Scout finished", body: "**Facture reçue** — [voir](https://example.com)" }] };
    const html = renderToStaticMarkup(createElement(StoreContext.Provider, { value: { state, dispatch: vi.fn() } as never }, createElement(NotificationsPanel, { onClose: () => {} })));
    expect(html).toContain("Facture reçue — voir");
    expect(html).not.toContain("**");
  });
});

describe("earlierItems", () => {
  const entry = (over: Partial<NotificationLogEntry>): NotificationLogEntry => ({ id: "a", at: 1, read: true, kind: "done", botId: "leo", botName: "Leo", threadId: "t", title: "Leo finished", body: "Done", ...over });
  const rooms = [{ threadId: "room", name: "Web team", tasks: [{ threadId: "room-2" }] }];

  it("keeps the latest read line of each conversation, and names its group", () => {
    const rows = earlierItems([entry({ id: "new", threadId: "room-2", body: "" }), entry({ id: "old", threadId: "room-2" }), entry({ id: "b", messageId: "m" })], [], rooms);
    expect(rows.map((row) => [row.id, row.text, row.roomName, row.messageId])).toEqual([["new", "Leo finished", "Web team", undefined], ["b", "Done", undefined, "m"]]);
  });

  it("leaves out what is unread, belongs to no conversation, or is in the inbox now", () => {
    const [current] = earlierItems([entry({})], [], rooms);
    expect(earlierItems([entry({ read: false }), entry({ threadId: "" })], [], rooms)).toEqual([]);
    expect(earlierItems([entry({})], [current!], rooms)).toEqual([]);
  });
});

describe("postNotificationRead", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (ok: boolean, body: unknown = {}) => ({ ok, json: async () => body });

  it("does nothing more when the server accepts the request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(true));
    vi.stubGlobal("fetch", fetchMock);
    const dispatch = vi.fn();
    await postNotificationRead("/api/notifications/read-all", dispatch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("reloads the feed from the server after an HTTP error", async () => {
    const feed = [{ id: "n1" }];
    const fetchMock = vi.fn().mockResolvedValueOnce(reply(false)).mockResolvedValueOnce(reply(true, { notifications: feed }));
    vi.stubGlobal("fetch", fetchMock);
    const dispatch = vi.fn();
    await postNotificationRead("/api/notifications/n1/read", dispatch);
    expect(dispatch).toHaveBeenCalledWith({ type: "notificationsHydrated", notifications: feed });
  });

  it("reloads the feed after a network error, and stays quiet if that fails too", async () => {
    const feed = [{ id: "n1" }];
    const dispatch = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(reply(true, { notifications: feed })));
    await postNotificationRead("/api/notifications/n1/read", dispatch);
    expect(dispatch).toHaveBeenCalledWith({ type: "notificationsHydrated", notifications: feed });
    dispatch.mockClear();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(postNotificationRead("/api/notifications/n1/read", dispatch)).resolves.toBeUndefined();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
