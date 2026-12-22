import { DatabaseSync } from "node:sqlite";
import { parentPort, workerData } from "node:worker_threads";
import { libraryInDatabase } from "./message-library-query.ts";
import { searchMessagesInDatabase } from "./message-search-query.ts";
import type { MessageRead, MessageReadReply } from "./message-search-worker.ts";

const read = (db: DatabaseSync, request: MessageRead) =>
  request.read === "library" ? libraryInDatabase(db, request.threadIds) : searchMessagesInDatabase(db, request.query, request.limit, request.threadId);

// Closing after each scan keeps no old database inode open across a workspace restore.
parentPort!.on("message", (request: MessageRead & { id: number }) => {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(workerData.file, { readOnly: true });
    parentPort!.postMessage({ id: request.id, found: read(db, request) } satisfies MessageReadReply);
  } catch {
    // Database errors can contain private paths or query text.
    parentPort!.postMessage({ id: request.id, failed: true } satisfies MessageReadReply);
  } finally {
    db?.close();
  }
});
