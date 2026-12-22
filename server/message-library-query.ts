import type { DatabaseSync } from "node:sqlite";

import type { LibraryItem } from "../shared/library.ts";
import { messageFileTargets, pathIdentity, referencedFileName, referencedPathIdentity } from "./message-file.ts";
import type { Message } from "./store.ts";

/** Rows that may hold something a bot made. JSON.stringify escapes quotes inside strings, so these keys are real ones. */
export const LIBRARY_ROWS = "kind = 'app' OR (kind = 'text' AND role = 'bot' AND (instr(text, '](') > 0 OR instr(json, '\"source\":') > 0 OR (instr(json, '\"attachments\":[') > 0 AND instr(json, '\"fromTool\"') = 0)))";

const FILE_NAME = /[^\s.].*\.[a-z0-9]{1,8}$/i;
const LOCAL_TARGET = /\]\(\s*<?(?!https?:|mailto:|#)|^\s*\[[^\]]+\]:/im;

function linkedFiles(text: string): Array<Pick<LibraryItem, "key" | "name" | "path">> {
  if (!LOCAL_TARGET.test(text)) return [];
  return messageFileTargets(text).flatMap((path) => {
    const name = referencedFileName(path);
    if (!name || !FILE_NAME.test(name)) return [];
    try { return [{ key: `file:${referencedPathIdentity(path)}`, name, path }]; } catch { return []; }
  });
}

function sentFiles(message: Pick<Message, "attachments">): Array<Pick<LibraryItem, "key" | "name" | "path" | "unnamed">> {
  return (message.attachments ?? []).flatMap((attachment) => {
    if (attachment.kind === "audio" || (attachment.kind === "image" && attachment.fromTool)) return [];
    const stored = attachment.path.slice(attachment.path.lastIndexOf("/") + 1);
    return [{
      key: `file:${attachment.source ? pathIdentity(attachment.source) : stored}`,
      path: attachment.path, name: attachment.name || stored, ...(attachment.name ? {} : { unnamed: true as const }),
    }];
  });
}

/** What bots made in these conversations, newest first and each thing once. */
export function libraryInDatabase(database: DatabaseSync, threadIds: readonly string[]): LibraryItem[] {
  const rows = database.prepare(
    `SELECT thread_id, id, at, json FROM messages INDEXED BY messages_library WHERE thread_id IN (SELECT value FROM json_each(?)) AND (${LIBRARY_ROWS}) ORDER BY at DESC`,
  ).all(JSON.stringify(threadIds)) as Array<{ thread_id: string; id: string; at: number; json: string }>;
  const items = new Map<string, LibraryItem>();
  for (const row of rows) {
    const message = JSON.parse(row.json) as Message;
    const where = { at: row.at, threadId: row.thread_id, messageId: row.id };
    const made: LibraryItem[] = message.kind === "app"
      ? message.app?.doc ? [{ key: `app:${row.id}`, kind: "app", name: message.app.title, ...where }] : []
      : [...sentFiles(message), ...linkedFiles(message.text ?? "")].map((file) => ({ ...file, kind: "file", ...where }));
    for (const item of made) if (!items.has(item.key)) items.set(item.key, item);
  }
  return [...items.values()];
}
