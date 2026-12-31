import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

import { runControlOpenpals } from "../scripts/control-openpals.ts";
import { launchRestartableServer } from "./testing/restartable-server.ts";

const RESEND_WINDOW_MS = 60 * 60_000;

it("takes a message sent again with its own id after a restart, at the end of the time it may be sent again, as the one it already has, in a chat and in a room", async () => {
  const server = await launchRestartableServer();
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${server.url}${path}`, {
      method, headers: { "content-type": "application/json", origin: server.url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() as any };
  };
  try {
    const { bot } = await runControlOpenpals(["new-bot", "--name", "Scout", "--url", server.url]) as { bot: { id: string; activeTaskId: string } };
    const { channel: group } = await runControlOpenpals(["new-channel", "--name", "Room", "--members", bot.id, "--url", server.url]) as { channel: { id: string; activeTaskId: string } };
    const chats = [
      { path: `/api/bots/${bot.id}/messages`, threadId: bot.activeTaskId, send: { text: "hello", sendId: "resent-chat-0123456789" } },
      { path: `/api/groups/${group.id}/messages`, threadId: group.activeTaskId, send: { text: "@Scout hello", mode: "chat", sendId: "resent-room-0123456789" } },
    ];
    const rows = async (threadId: string) => (await api("GET", `/api/threads/${threadId}/messages?limit=200`)).body.messages as { id: string; role: string; kind: string; sendId?: string }[];
    const replies = async (threadId: string) => (await rows(threadId)).filter((row) => row.role === "bot" && row.kind === "text").length;

    for (const chat of chats) {
      const before = await replies(chat.threadId);
      const first = await api("POST", chat.path, { ...chat.send, threadId: chat.threadId });
      expect(first.status, JSON.stringify(first.body)).toBe(202);
      await expect.poll(() => replies(chat.threadId), { timeout: 30_000 }).toBe(before + 1);
    }
    const kept = await Promise.all(chats.map((chat) => rows(chat.threadId)));

    await server.stop();
    const db = new DatabaseSync(join(server.dataDir, "messages.db"));
    for (const chat of chats) {
      db.prepare("UPDATE messages SET at = at - ?, json = json_set(json, '$.at', at - ?) WHERE thread_id = ?").run(RESEND_WINDOW_MS, RESEND_WINDOW_MS, chat.threadId);
    }
    db.close();
    await server.start();

    for (const [index, chat] of chats.entries()) {
      const original = kept[index]!.find((row) => row.sendId === chat.send.sendId)!;
      const again = await api("POST", chat.path, { ...chat.send, threadId: chat.threadId });
      expect(again).toMatchObject({ status: 202, body: { threadId: chat.threadId, message: { id: original.id } } });
      expect((await api("POST", chat.path, { ...chat.send, text: "something else", threadId: chat.threadId })).status).toBe(409);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      expect((await rows(chat.threadId)).map((row) => row.id)).toEqual(kept[index]!.map((row) => row.id));
    }
  } finally {
    await server.close();
  }
}, 120_000);
