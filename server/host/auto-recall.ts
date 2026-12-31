import { autoRecallEnabled, type AppConfig } from "../config.ts";
import { buildRecall, recallRooms, recallThreadIds } from "../recall.ts";
import { personOf, type PersonName } from "../replies.ts";
import type { BotRecord, GroupRecord, Store } from "../store.ts";

export interface AutoRecallDeps {
  cfg: AppConfig;
  store: Pick<Store, "bot" | "groups" | "taskByThread" | "messagesFor">;
  roomFeedsBot(group: GroupRecord, bot: BotRecord): boolean;
  readable(threadId: string): boolean;
}

/** `conversations` only for a 1:1 turn the person started: another bot, a webhook or a room must not pull a private chat into its reply. */
export function createAutoRecall({ cfg, store, roomFeedsBot, readable }: AutoRecallDeps) {
  return async function autoRecallPrompt(bot: BotRecord, threadId: string, message: string, opts: { conversations: boolean; userName: PersonName }): Promise<string> {
    if (bot.memoryEnabled === false || !autoRecallEnabled(cfg)) return "";
    let roomByThread = new Map<string, GroupRecord>();
    try {
      const recalled = await buildRecall({
        botId: bot.id,
        message,
        threadIds: () => {
          const current = opts.conversations ? store.bot(bot.id) : undefined;
          if (!current) return [];
          roomByThread = recallRooms(store.groups, current, roomFeedsBot);
          return recallThreadIds(current, roomByThread).filter((id) => id !== threadId && readable(id));
        },
        label: (id) => {
          const room = roomByThread.get(id);
          if (room) return `room ${JSON.stringify(room.name)}`;
          const task = store.taskByThread(bot.id, id);
          if (task) return `chat ${JSON.stringify(task.title)}`;
          return id === bot.threadId ? "your main chat" : "an earlier chat";
        },
        author: (hit) => (hit.role === "user" ? hit.peer ?? personOf(opts.userName, typeof opts.userName === "string" ? {} : store.messagesFor(hit.threadId).find((line) => line.id === hit.messageId) ?? {}) : hit.from ?? bot.name),
      });
      if (recalled) console.log(`auto-recall: ${bot.name} (${bot.id}) got ${recalled.notes} note and ${recalled.conversations} conversation passage(s) in ${threadId}`);
      return recalled?.text ?? "";
    } catch (err) {
      console.warn(`auto-recall failed for ${bot.id}: ${(err as Error).message}`);
      return "";
    }
  };
}
