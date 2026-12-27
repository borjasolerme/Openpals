import type { InboxItem, InboxReason } from "../shared/inbox.ts";
import type { NotificationLogEntry, NotifyKind } from "../shared/notification.ts";
import type { NeedsYouItem } from "../shared/today.ts";

export const INBOX_NEW_LIMIT = 30;

/** Notifications that ask for the person's hands; they stay in the inbox only while the conversation waits. */
const ASKS: ReadonlySet<NotifyKind> = new Set(["approval", "question", "sign-in", "secret"]);
const LOOK_AT: Partial<Record<NotifyKind, InboxReason>> = { mention: "mention", "turn-failed": "failed", "routine-failed": "failed", incident: "failed" };

export interface MessageBehind {
  id: string;
  /** Its words are the notification's, so it is that message and not only the newest one. */
  sure: boolean;
}

export interface InboxSources {
  needs: readonly NeedsYouItem[];
  /** Conversations resting on the person now. */
  waiting: readonly { botId: string; threadId: string }[];
  /** Newest first. */
  log: readonly NotificationLogEntry[];
  done: ReadonlySet<string>;
  botName: (botId: string) => string | undefined;
  roomName: (threadId: string) => string | undefined;
  /** Whether the person wrote in the conversation after its question. */
  answered: (threadId: string) => boolean;
  messageBehind: (threadId: string, at: number, text: string) => MessageBehind | null;
}

/** The person's inbox: one row per conversation, what rests on them first, then what is new. */
export function inboxItems(sources: InboxSources): InboxItem[] {
  const rows = new Map<string, InboxItem>();
  const waiting = new Set(sources.waiting.map((conversation) => conversation.threadId));
  const doneAt = new Map<string, number>();
  const add = (item: Omit<InboxItem, "botName" | "roomName">) => {
    if (sources.done.has(item.id)) return void doneAt.set(item.threadId, Math.max(item.at, doneAt.get(item.threadId) ?? 0));
    const botName = sources.botName(item.botId), roomName = sources.roomName(item.threadId);
    if (botName !== undefined && !rows.has(item.threadId)) rows.set(item.threadId, { ...item, botName, ...(roomName ? { roomName } : {}) });
  };
  const located = (threadId: string, at: number, text: string) => {
    const message = sources.messageBehind(threadId, at, text);
    return message ? { messageId: message.id } : {};
  };

  for (const need of [...sources.needs].sort((a, b) => b.at - a.at)) {
    const botId = "botId" in need ? need.botId : need.botIds[0];
    if (!botId || !need.threadId) continue;
    const { threadId, at } = need;
    if (need.kind === "question" && !waiting.has(threadId) && sources.answered(threadId)) continue;
    const text = need.kind === "connection" ? `${need.app}: ${need.text}` : "text" in need ? need.text : undefined;
    add({ id: need.id, at, reason: need.kind, needsYou: true, botId, threadId, ...located(threadId, at, text ?? ""), ...(text ? { text } : {}) });
  }

  for (const { botId, threadId } of sources.waiting) {
    const ask = sources.log.find((entry) => entry.threadId === threadId && ASKS.has(entry.kind));
    if (doneAt.has(threadId) && (ask?.at ?? 0) <= doneAt.get(threadId)!) continue;
    add({
      id: ask?.id ?? `waiting-${threadId}`, at: ask?.at ?? 0, reason: "waiting", needsYou: true, botId, threadId,
      ...(ask ? { ...located(threadId, ask.at, ask.body), text: ask.body || ask.title } : {}),
    });
  }

  const unread = sources.log.filter((entry) => !entry.read && entry.threadId && !ASKS.has(entry.kind) && entry.kind !== "ideas");
  const fromLog = (entry: NotificationLogEntry, reason: InboxReason, needsYou: boolean) => {
    const message = entry.messageId ? { id: entry.messageId, sure: true } : sources.messageBehind(entry.threadId, entry.at, entry.body);
    if (entry.kind === "nudge" && !message?.sure) return;
    add({ id: entry.id, at: entry.at, reason, needsYou, botId: entry.botId, threadId: entry.threadId, ...(message ? { messageId: message.id } : {}), text: entry.body || entry.title });
  };
  for (const entry of unread) {
    const reason = LOOK_AT[entry.kind];
    if (reason) fromLog(entry, reason, true);
  }
  const resting = rows.size;
  for (const entry of unread) {
    if (rows.size - resting >= INBOX_NEW_LIMIT) break;
    if (!LOOK_AT[entry.kind]) fromLog(entry, "message", false);
  }

  return [...rows.values()].sort((a, b) => Number(b.needsYou) - Number(a.needsYou) || b.at - a.at);
}

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const OPENING = 24;

/** Whether a notification's line quotes this message. A routine's line starts with its name and a colon. */
export function quotesMessage(line: string, message: string): boolean {
  const said = letters(message);
  const parts = line.split(": ");
  return parts.some((_, index) => {
    const opening = letters(parts.slice(index).join(": ")).slice(0, OPENING);
    return opening.length > 0 && said.includes(opening);
  });
}
