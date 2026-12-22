import { randomUUID } from "node:crypto";
import type { Notification, NotificationLogEntry } from "../shared/notification.ts";
import { NEEDS_YOU_WINDOW_MS } from "../shared/today.ts";
import { quotesMessage, type MessageBehind } from "./inbox.ts";
import { prepared, transaction } from "./message-db.ts";

const NOTIFICATION_LOG_LIMIT = 500;
const INBOX_DONE_KEPT_MS = NEEDS_YOU_WINDOW_MS + 24 * 60 * 60_000;

const rowToNotificationLogEntry = (row: {
  id: string; at: number; kind: string; bot_id: string; bot_name: string; thread_id: string;
  group_id: string | null; title: string; body: string; avatar_url: string | null; message_id: string | null; read: number;
}): NotificationLogEntry => ({
  id: row.id,
  at: row.at,
  kind: row.kind as NotificationLogEntry["kind"],
  botId: row.bot_id,
  botName: row.bot_name,
  threadId: row.thread_id,
  ...(row.group_id ? { groupId: row.group_id } : {}),
  title: row.title,
  body: row.body,
  ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
  read: row.read !== 0,
  ...(row.message_id ? { messageId: row.message_id } : {}),
});

export function insertNotificationLog(entry: NotificationLogEntry): void {
  transaction(() => {
    prepared(
      "INSERT INTO notification_log(id, at, kind, bot_id, bot_name, thread_id, group_id, title, body, avatar_url, message_id, read) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)",
    ).run(entry.id, entry.at, entry.kind, entry.botId, entry.botName, entry.threadId, entry.groupId ?? null, entry.title, entry.body, entry.avatarUrl ?? null, entry.messageId ?? null);
    prepared(
      "DELETE FROM notification_log WHERE id NOT IN (SELECT id FROM notification_log ORDER BY at DESC, rowid DESC LIMIT ?)",
    ).run(NOTIFICATION_LOG_LIMIT);
  });
}

/** A failed write is logged and the entry still returned, so the live frame is never lost to a full disk. */
export function logNotification(notification: Notification): NotificationLogEntry {
  const entry: NotificationLogEntry = { ...notification, id: randomUUID(), at: Date.now(), read: false };
  try {
    const message = messageBehind(entry.threadId, entry.at, entry.body);
    if (message?.sure) entry.messageId = message.id;
    insertNotificationLog(entry);
  } catch (error) {
    console.error("[notify] could not save the notification to the feed:", error);
  }
  return entry;
}

export function recentNotificationLog(limit = NOTIFICATION_LOG_LIMIT): NotificationLogEntry[] {
  const rows = prepared(
    "SELECT id, at, kind, bot_id, bot_name, thread_id, group_id, title, body, avatar_url, message_id, read FROM notification_log ORDER BY at DESC, rowid DESC LIMIT ?",
  ).all(limit) as Array<Parameters<typeof rowToNotificationLogEntry>[0]>;
  return rows.map(rowToNotificationLogEntry);
}

const SAID_KINDS = "('text', 'options', 'signin', 'secret', 'draft', 'app', 'connector')";
const SAID_LOOKED_AT = 8;
const LOGGED_BEFORE_SAID_MS = 1_500;

/** The message a notification logged at `at` speaks of: the one its line quotes, or else the newest its bot had written. */
export function messageBehind(threadId: string, at: number, line: string): MessageBehind | null {
  const rows = prepared(
    `SELECT id, coalesce(text, '') || ' ' || CASE WHEN kind = 'text' THEN '' ELSE json END AS said FROM messages INDEXED BY messages_thread_at ` +
    `WHERE thread_id = ? AND at <= ? AND role = 'bot' AND kind IN ${SAID_KINDS} ORDER BY at DESC, rowid DESC LIMIT ${SAID_LOOKED_AT}`,
  ).all(threadId, at + LOGGED_BEFORE_SAID_MS) as Array<{ id: string; said: string }>;
  const quoted = rows.find((row) => quotesMessage(line, row.said));
  if (quoted) return { id: quoted.id, sure: true };
  return rows[0] ? { id: rows[0].id, sure: false } : null;
}

/** What the person took out of their inbox. Nothing older than the inbox looks back is kept. */
export function inboxDone(): Set<string> {
  return new Set((prepared("SELECT id FROM inbox_done").all() as Array<{ id: string }>).map((row) => row.id));
}

export function markInboxDone(id: string, now = Date.now()): void {
  prepared("DELETE FROM inbox_done WHERE at < ?").run(now - INBOX_DONE_KEPT_MS);
  prepared("INSERT OR REPLACE INTO inbox_done(id, at) VALUES (?, ?)").run(id, now);
}

export function markNotificationLogRead(ids: readonly string[]): void {
  prepared("UPDATE notification_log SET read = 1 WHERE read = 0 AND id IN (SELECT value FROM json_each(?))").run(JSON.stringify(ids));
}

/** Opening a conversation reads its notifications, questions and approvals included. Returns the ids it flipped. */
export function markThreadNotificationLogRead(threadId: string, includeSpend = true): string[] {
  const rows = prepared("UPDATE notification_log SET read = 1 WHERE thread_id = ? AND read = 0 AND (? OR kind != 'spend') RETURNING id").all(threadId, includeSpend ? 1 : 0) as Array<{ id: string }>;
  return rows.map((row) => row.id);
}
