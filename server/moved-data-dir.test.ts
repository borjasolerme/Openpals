import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MOVED_FROM_NAME } from "./data-dir-lease.ts";
import { repairMovedDataDir } from "./moved-data-dir.ts";
import { removeTempDir } from "./testing/cleanup.ts";

let root: string;
let from: string;
let dataDir: string;
const json = (name: string) => JSON.parse(readFileSync(join(dataDir, name), "utf8"));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "openpals-moved-"));
  from = join(root, "before");
  dataDir = join(root, "after");
  mkdirSync(join(dataDir, "workspaces", "bot-1", "memory"), { recursive: true });
  mkdirSync(join(dataDir, "bots", "bot-1"), { recursive: true });
});

afterEach(async () => { await removeTempDir(root); });

describe("a data folder that was moved", () => {
  it("is left alone when nothing says it moved", () => {
    writeFileSync(join(dataDir, "groups.json"), JSON.stringify([{ id: "g1", pinnedCwd: join(from, "workspaces", "bot-1") }]));
    expect(repairMovedDataDir(dataDir)).toBeNull();
    expect(json("groups.json")[0].pinnedCwd).toBe(join(from, "workspaces", "bot-1"));
  });

  it("has every saved path that pointed into the old folder point into the new one, once", () => {
    const outside = join(root, "projects", "site");
    writeFileSync(join(dataDir, MOVED_FROM_NAME), from);
    writeFileSync(join(dataDir, "bots.json"), JSON.stringify([
      { id: "bot-1", name: "Mira", tasks: [{ id: "t1", cwd: join(from, "workspaces", "bot-1") }, { id: "t2", cwd: outside }] },
    ]));
    writeFileSync(join(dataDir, "groups.json"), JSON.stringify([{ id: "g1", pinnedCwd: join(from, "workspaces", "bot-1") }]));
    writeFileSync(join(dataDir, "workspaces", "bot-1", "MEMORY.md"), `Notes are in ${join(from, "workspaces", "bot-1", "notes.md")}.\n`);
    const db = new DatabaseSync(join(dataDir, "messages.db"));
    db.exec("CREATE TABLE messages (thread_id TEXT, id TEXT, json TEXT, text TEXT)");
    const message = { id: "m1", role: "user", text: "see the file", attachments: [{ name: "a.png", path: join(from, "attachments", "a.png") }] };
    db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?)").run("t1", "m1", JSON.stringify(message), message.text);
    db.close();

    expect(repairMovedDataDir(dataDir)).toBe(from);

    expect(json("bots.json")[0].tasks.map((task: { cwd: string }) => task.cwd)).toEqual([join(dataDir, "workspaces", "bot-1"), outside]);
    expect(json("groups.json")[0].pinnedCwd).toBe(join(dataDir, "workspaces", "bot-1"));
    expect(readFileSync(join(dataDir, "workspaces", "bot-1", "MEMORY.md"), "utf8")).toBe(`Notes are in ${join(dataDir, "workspaces", "bot-1", "notes.md")}.\n`);
    const reopened = new DatabaseSync(join(dataDir, "messages.db"));
    const saved = JSON.parse(String(reopened.prepare("SELECT json FROM messages").get()!.json)) as typeof message;
    reopened.close();
    expect(saved.attachments[0]!.path).toBe(join(dataDir, "attachments", "a.png"));
    expect(existsSync(join(dataDir, MOVED_FROM_NAME))).toBe(false);
    expect(repairMovedDataDir(dataDir)).toBeNull();
  });
});
