import type { DatabaseSync } from "node:sqlite";

import { toolApps } from "../shared/today-outcomes.ts";

/** The rows the Today page reads, and among them the failed tool calls. JSON.stringify escapes every quote inside a
 * string value, so a stored row holds the bare text "ok":false only as a real key. */
export const WORK_KINDS = "kind IN ('activity', 'digest', 'options')";
export const FAILED_CALL = "kind = 'activity' AND instr(json, '\"ok\":false') > 0";
export const MULTI_EXECUTE_INPUT = "CASE WHEN json_extract(json, '$.tool.name') LIKE '%MULTI\\_EXECUTE%' ESCAPE '\\' THEN json_extract(json, '$.tool.input') END AS input";
/** A line the person typed themselves, not one another bot, the API or a relay left for them. */
export const PERSON_LINE = "AND role = 'user' AND kind = 'text' AND json_extract(json, '$.sendId') IS NOT NULL " +
  "AND json_extract(json, '$.peerAsk') IS NULL AND json_extract(json, '$.relayed') IS NULL";

/** What might still need the person since a time: open cards, failed tool calls, and the turns that settle them. JSON booleans read as 1 or 0. */
export interface AttentionRow {
  threadId: string;
  id: string;
  at: number;
  kind: "options" | "activity" | "digest";
  fromBotId: string | null;
  digestBotId: string | null;
  name: string | null;
  setup: number | null;
  place: string | null;
  output: string | null;
  input: string | null;
  card: string | null;
}

export function attentionInDatabase(database: DatabaseSync, since: number): AttentionRow[] {
  const columns = "SELECT thread_id AS threadId, id, at, kind, json_extract(json, '$.from.botId') AS fromBotId, json_extract(json, '$.digest.botId') AS digestBotId, " +
    "json_extract(json, '$.tool.name') AS name, json_extract(json, '$.tool.setup') AS setup, json_extract(json, '$.tool.place') AS place, " +
    `substr(json_extract(json, '$.tool.output'), 1, 2000) AS output, ${MULTI_EXECUTE_INPUT}, ` +
    "CASE WHEN kind = 'options' THEN json_extract(json, '$.card') END AS card";
  return database.prepare(
    `${columns} FROM messages INDEXED BY messages_work_at WHERE ${WORK_KINDS} AND kind = 'options' AND at >= ? ` +
    "AND json_extract(json, '$.card.answered') IS NULL AND coalesce(json_extract(json, '$.card.dismissed'), 0) = 0 " +
    "AND coalesce(json_extract(json, '$.card.expired'), 0) = 0 AND json_extract(json, '$.inbox') IS NULL " +
    `UNION ALL ${columns} FROM messages INDEXED BY messages_failed_at WHERE ${FAILED_CALL} AND at >= ? AND json_extract(json, '$.tool.ok') = 0 ` +
    `UNION ALL ${columns} FROM messages INDEXED BY messages_work_at WHERE ${WORK_KINDS} AND kind = 'digest' AND at >= ? ` +
    "AND json_extract(json, '$.turnSucceeded') = 1 ORDER BY at",
  ).all(since, since, since) as unknown as AttentionRow[];
}

/** An app whose connection broke at a time. */
export interface BrokenApp { app: string; at: number }

/** The broken apps a later call used successfully. One pass, newest call first: an app in use settles within a few rows,
 * so a week of calls is read only for an app nothing has used since. */
export function mendedAppsInDatabase(database: DatabaseSync, broken: readonly BrokenApp[]): string[] {
  const left = new Map(broken.map(({ app, at }) => [app, at]));
  const mended: string[] = [];
  if (!left.size) return mended;
  const calls = database.prepare(
    `SELECT at, json_extract(json, '$.tool.name') AS name, ${MULTI_EXECUTE_INPUT} FROM messages ` +
    `INDEXED BY messages_work_at WHERE ${WORK_KINDS} AND kind = 'activity' AND at > ? AND json_extract(json, '$.tool.ok') = 1 ORDER BY at DESC`,
  ).iterate(Math.min(...left.values())) as unknown as Iterable<{ at: number; name: string | null; input: string | null }>;
  for (const call of calls) {
    for (const [app, at] of left) if (call.at <= at) left.delete(app);
    if (call.name) for (const app of toolApps(call.name, call.input ?? undefined)) if (left.delete(app)) mended.push(app);
    if (!left.size) break;
  }
  return mended;
}

/** Of these moments, the conversations the person has written in since. */
export function answeredThreadsInDatabase(database: DatabaseSync, asked: ReadonlyArray<{ threadId: string; at: number }>): string[] {
  const wrote = database.prepare(`SELECT 1 FROM messages INDEXED BY messages_thread_at WHERE thread_id = ? AND at > ? ${PERSON_LINE} LIMIT 1`);
  return asked.filter(({ threadId, at }) => wrote.get(threadId, at)).map(({ threadId }) => threadId);
}
