import { DatabaseSync } from "node:sqlite";
import { parentPort, workerData } from "node:worker_threads";
import { answeredThreadsInDatabase, attentionInDatabase, mendedAppsInDatabase } from "./message-attention-query.ts";
import { libraryInDatabase } from "./message-library-query.ts";
import { memoryRows, recallRows } from "./message-recall-query.ts";
import { searchMessagesInDatabase } from "./message-search-query.ts";
import type { MessageRead, MessageReadReply } from "./message-search-worker.ts";

function read(db: DatabaseSync, request: MessageRead): unknown[] {
  switch (request.read) {
    case "search": return searchMessagesInDatabase(db, request.query, request.limit, request.threadId);
    case "library": return libraryInDatabase(db, request.threadIds);
    case "recall-messages": return recallRows((sql) => db.prepare(sql), request.match, request.threadIds, { sql: "", params: [] }, request.limit);
    case "recall-memory": return memoryRows((sql) => db.prepare(sql), request.match, request.botId, request.limit, true);
    case "attention": return attentionInDatabase(db, request.since);
    case "mended": return mendedAppsInDatabase(db, request.broken);
    case "answered": return answeredThreadsInDatabase(db, request.asked);
  }
}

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
