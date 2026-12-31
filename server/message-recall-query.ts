import type { StatementSync } from "node:sqlite";

type Prepare = (sql: string) => StatementSync;

export const PEER_NOTE_HEAD_CHARS = 160;
const SNIPPET_TOKENS = 48;

export interface RecallWindow {
  sql: string;
  params: number[];
}

export interface RecallRow {
  thread_id: string;
  id: string;
  at: number;
  role: string;
  kind: string;
  from_name: string | null;
  peer_name: string | null;
  head: string;
  snippet: string;
}

export interface MemoryRow {
  path: string;
  mtime_ms: number;
  snippet: string;
}

const MATCHING_ROWS =
  "SELECT m.thread_id, m.id, m.at, m.role, m.kind, json_extract(m.json, '$.from.name') AS from_name, " +
  `json_extract(m.json, '$.peerAsk.name') AS peer_name, substr(m.text, 1, ${PEER_NOTE_HEAD_CHARS}) AS head, ` +
  `snippet(messages_fts, 0, '[', ']', '…', ${SNIPPET_TOKENS}) AS snippet ` +
  "FROM messages_fts CROSS JOIN messages m ON m.rowid = messages_fts.rowid WHERE messages_fts MATCH ? AND m.kind IN ('text', 'digest') AND ";
const BEST_FIRST = " ORDER BY (m.kind = 'digest'), bm25(messages_fts), m.at DESC LIMIT ?";
const rowsOfThreads = (window: string) =>
  `SELECT o.rowid FROM json_each(?) t CROSS JOIN messages o INDEXED BY messages_thread_at ON o.thread_id = t.value${window}`;

/** FTS5 (SQLite 3.53 to 3.54) takes a bare rowid as its own lookup and would run the match once per row number; the unary
 * plus keeps it out. */
const ownRowsSql = (window: string) => `${MATCHING_ROWS}+messages_fts.rowid IN (${rowsOfThreads(window)})${BEST_FIRST}`;
const everyMatchSql = (window: string) => `${MATCHING_ROWS}m.thread_id IN (SELECT value FROM json_each(?))${window}${BEST_FIRST}`;

/** Collecting row numbers first costs more than the reads it saves once these threads hold a quarter of all rows. */
function shareOfRows(prepare: Prepare, threads: string, window: RecallWindow): "none" | "few" | "many" {
  const { newest } = prepare("SELECT max(rowid) AS newest FROM messages").get() as { newest: number | null };
  const quarter = Math.ceil((newest ?? 0) / 4);
  const { held } = prepare(`SELECT count(*) AS held FROM (${rowsOfThreads(window.sql)} LIMIT ?)`).get(threads, ...window.params, quarter) as { held: number };
  if (held === 0) return "none";
  return held < quarter ? "few" : "many";
}

export function recallRows(prepare: Prepare, match: string, threadIds: readonly string[], window: RecallWindow, limit: number): RecallRow[] {
  const threads = JSON.stringify(threadIds);
  const share = shareOfRows(prepare, threads, window);
  if (share === "none") return [];
  const sql = share === "few" ? ownRowsSql(window.sql) : everyMatchSql(window.sql);
  return prepare(sql).all(match, threads, ...window.params, limit) as unknown[] as RecallRow[];
}

export function memoryRows(prepare: Prepare, match: string, botId: string, limit: number, topicsOnly: boolean): MemoryRow[] {
  return prepare(
    "SELECT f.path, f.mtime_ms, " +
      `snippet(memory_fts, 0, '[', ']', '…', ${SNIPPET_TOKENS}) AS snippet ` +
      "FROM memory_fts JOIN memory_files f ON f.rowid = memory_fts.rowid " +
      "WHERE memory_fts MATCH ? AND f.bot_id = ? " +
      (topicsOnly ? "AND f.path NOT IN ('MEMORY.md', 'memory/archive.md') AND f.path NOT LIKE 'memory/log/%' " : "") +
      "ORDER BY bm25(memory_fts), f.mtime_ms DESC LIMIT ?",
  ).all(match, botId, limit) as unknown[] as MemoryRow[];
}
