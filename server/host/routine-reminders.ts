import { recentNotificationLog } from "../notification-log.ts";
import { buildNotification, type Notification } from "../notify.ts";
import type { Store } from "../store.ts";

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** An automation's script left a reminder: its bot says it in its own chat, with no AI, the same line once a day. */
export function createRoutineReminders({ store, notify, now = Date.now }: {
  store: Pick<Store, "bot" | "appendMessage">;
  notify: (notification: Notification | null) => void;
  now?: () => number;
}) {
  return (botId: string, text: string): boolean => {
    const bot = store.bot(botId);
    if (!bot) return false;
    const said = recentNotificationLog().some((entry) => entry.kind === "nudge" && entry.botId === botId && entry.body === text && sameDay(entry.at, now()));
    if (said) return false;
    store.appendMessage(bot.threadId, { role: "bot", kind: "text", text });
    const notification = buildNotification("nudge", bot, bot.threadId, text, { avatarUrl: bot.avatarUrl });
    notify(notification && { ...notification, title: bot.name });
    return true;
  };
}
