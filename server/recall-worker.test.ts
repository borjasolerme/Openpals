import { mkdirSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DATA_DIR } from "./config.ts";
import { closeMessageDb, closeMessageSearch, insertMessage, recallMessages, recallMessagesAsync } from "./message-db.ts";
import { buildRecall } from "./recall.ts";
import { writeMemoryTopic } from "./workspace.ts";

beforeEach(() => {
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  for (const id of ["own", "private"]) {
    insertMessage(id, { id, at: 100, role: "user", kind: "text", text: `Mosaic travel invoice ${id}` });
    writeMemoryTopic(id, "travel.md", `Mosaic travel invoice note ${id}`);
  }
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeMessageSearch();
  closeMessageDb();
});

const input = { botId: "own", message: "Mosaic travel invoice", threadIds: () => ["own"], label: (id: string) => id, author: () => "Alex" };

it("recalls the bot's own notes and conversations without searching on the caller's thread", async () => {
  const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
  const recalled = await buildRecall(input);
  expect(recalled).toMatchObject({ notes: 1, conversations: 1 });
  expect(recalled?.text).toContain("Alex: Mosaic travel invoice own");
  expect(recalled?.text).toContain("note own");
  expect(recalled?.text).not.toContain("private");
  expect(prepare.mock.calls.filter(([sql]) => /_fts MATCH/.test(sql))).toEqual([]);
});

it("finds in the worker what the same search finds on the caller's thread", async () => {
  for (const query of ["Mosaic invoice", "absent words", ""]) {
    expect(await recallMessagesAsync(query, ["own", "private"], 5)).toEqual(recallMessages(query, ["own", "private"], 5, undefined, "any"));
  }
});

it("keeps conversations out of a turn that may not read them", async () => {
  expect(await buildRecall({ ...input, threadIds: () => [] })).toMatchObject({ notes: 1, conversations: 0 });
});

it("quotes nothing from a conversation the bot lost access to during the search", async () => {
  let readable = ["own", "private"];
  const reading = buildRecall({ ...input, threadIds: () => readable });
  readable = ["own"];
  const recalled = await reading;
  expect(recalled).toMatchObject({ conversations: 1 });
  expect(recalled?.text).not.toContain("private");
});

it("still recalls the notes of every bot when many turns start in the same minute", async () => {
  const recalled = await Promise.all(Array.from({ length: 40 }, () => buildRecall(input)));
  expect(recalled.every((result) => result?.notes === 1 && result.conversations === 1)).toBe(true);
});
