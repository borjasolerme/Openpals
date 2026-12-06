import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { writeFileAtomic } from "./atomic.ts";
import { cjkSearchText } from "./cjk-search.ts";
import { MOVED_FROM_NAME } from "./data-dir-lease.ts";
import { INSTRUCTION_FILE, restorePaths } from "./workspace-backup-paths.ts";

type Paths = ReturnType<typeof restorePaths>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function changeJson(path: string, change: (value: unknown) => void): void {
  if (!existsSync(path)) return;
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  const before = JSON.stringify(value);
  change(value);
  if (JSON.stringify(value) !== before) writeFileAtomic(path, JSON.stringify(value, null, 2), { mode: statSync(path).mode & 0o777 });
}

function filesUnder(root: string, dir = root): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(root, join(dir, entry.name)) : entry.isFile() ? [relative(root, join(dir, entry.name)).replaceAll("\\", "/")] : []);
}

function instructionFiles(dataDir: string): string[] {
  const found: string[] = [];
  for (const bot of existsSync(join(dataDir, "bots")) ? readdirSync(join(dataDir, "bots")) : []) found.push(`bots/${bot}/SOUL.md`);
  for (const bot of existsSync(join(dataDir, "workspaces")) ? readdirSync(join(dataDir, "workspaces")) : []) {
    found.push(`workspaces/${bot}/MEMORY.md`, ...filesUnder(dataDir, join(dataDir, "workspaces", bot, "memory")));
  }
  return found.filter((path) => INSTRUCTION_FILE.test(path) && existsSync(join(dataDir, path)));
}

function messages(dataDir: string, paths: Paths): void {
  for (const name of readdirSync(dataDir)) {
    if (!/^messages-[^/]+\.json$/.test(name)) continue;
    changeJson(join(dataDir, name), (value) => {
      const list = Array.isArray(value) ? value : record(value) && Array.isArray(value.messages) ? value.messages : [];
      for (const message of list) paths.message(message);
    });
  }
  const dbPath = join(dataDir, "messages.db");
  if (!existsSync(dbPath)) return;
  const db = new DatabaseSync(dbPath);
  try {
    const has = (table: string) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
    db.exec("BEGIN");
    if (has("messages")) {
      const searchText = (db.prepare("PRAGMA table_info(messages)").all() as Array<{ name: string }>).some((column) => column.name === "search_text");
      const update = db.prepare(`UPDATE messages SET json = ?, text = ?${searchText ? ", search_text = ?" : ""} WHERE thread_id = ? AND id = ?`);
      for (const row of db.prepare("SELECT thread_id, id, json FROM messages").all()) {
        const message: unknown = JSON.parse(String(row.json));
        paths.message(message);
        const json = JSON.stringify(message);
        const text = record(message) && typeof message.text === "string" ? message.text : null;
        if (json !== row.json) update.run(json, text, ...(searchText ? [cjkSearchText(text)] : []), row.thread_id, row.id);
      }
    }
    if (has("chat_followups")) {
      const update = db.prepare("UPDATE chat_followups SET payload = ? WHERE id = ?");
      for (const row of db.prepare("SELECT id, payload FROM chat_followups").all()) {
        const payload: unknown = JSON.parse(String(row.payload));
        paths.message(payload);
        const json = JSON.stringify(payload);
        if (json !== row.payload) update.run(json, row.id);
      }
    }
    db.exec("COMMIT");
  } finally {
    db.close();
  }
}

/** Every path saved inside `dataDir` that still points into `from`, the folder it was before it moved, now points
 * into `dataDir`: working folders, attachments, engine account folders, and paths written out in instructions. */
function rewriteMovedPaths(dataDir: string, from: string): void {
  const paths = restorePaths(from, resolve(dataDir));
  changeJson(join(dataDir, "bots.json"), (value) => {
    if (!Array.isArray(value)) return;
    for (const bot of value) if (record(bot)) {
      paths.definitions(bot, String(bot.id));
      if (typeof bot.soul === "string") bot.soul = paths.text(bot.soul);
    }
  });
  changeJson(join(dataDir, "groups.json"), (value) => {
    paths.definitions(value);
    if (Array.isArray(value)) for (const group of value) if (record(group) && typeof group.bulletin === "string") group.bulletin = paths.text(group.bulletin);
  });
  for (const name of ["config.json", "calendar-calls.json"]) changeJson(join(dataDir, name), (value) => paths.definitions(value));
  changeJson(join(dataDir, "routines.json"), (value) => {
    paths.definitions(value);
    if (record(value) && Array.isArray(value.routines)) for (const routine of value.routines) {
      if (record(routine) && typeof routine.prompt === "string") routine.prompt = paths.text(routine.prompt);
    }
  });
  for (const path of instructionFiles(dataDir)) {
    const before = readFileSync(join(dataDir, path), "utf8");
    const after = paths.text(before);
    if (after !== before) writeFileAtomic(join(dataDir, path), after, { mode: statSync(join(dataDir, path)).mode & 0o777 });
  }
  messages(dataDir, paths);
}

/** Run once the data folder's lease is held and before anything loads from it. Returns the folder it was moved from. */
export function repairMovedDataDir(dataDir: string): string | null {
  const note = join(dataDir, MOVED_FROM_NAME);
  if (!existsSync(note)) return null;
  const from = readFileSync(note, "utf8").trim();
  if (from && resolve(from) !== resolve(dataDir)) rewriteMovedPaths(dataDir, from);
  unlinkSync(note);
  return from || null;
}
