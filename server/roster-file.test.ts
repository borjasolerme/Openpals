import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { OwnedFile } from "./atomic.ts";
import { loadRoster } from "./roster-file.ts";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "roster-")); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); rmSync(dir, { recursive: true, force: true }); });

const open = (text?: string, room = false) => {
  const path = join(dir, "bots.json");
  if (text !== undefined) writeFileSync(path, text);
  const file = new OwnedFile(path);
  return { path, file, roster: loadRoster(file, { room }) };
};

it("reads a list, and a missing file as a new place that can be saved", () => {
  expect(open('[{"id":"a","tasks":[{"threadId":"t"}]}]').roster).toMatchObject({ list: [{ id: "a" }], loaded: true, unreadable: false });
  rmSync(join(dir, "bots.json"));
  const fresh = open();
  expect(fresh.roster).toEqual({ list: [], loaded: false, unreadable: false });
  expect(fresh.file.write("[]")).toBe(true);
});

it.each(["{not json", "", "{}", "null", "[null]", "[{}]", '[{"id":"a"},{"name":"no id"}]', '[{"id":"a","tasks":[{}]}]'])("never writes over %j", (text) => {
  const { path, file, roster } = open(text);
  expect(roster).toEqual({ list: [], loaded: false, unreadable: true });
  expect(() => file.write("[]")).toThrow(/will not be overwritten/);
  expect(readFileSync(path, "utf8")).toBe(text);
});

it("needs a room's members", () => {
  expect(open('[{"id":"g"}]', true).roster.unreadable).toBe(true);
  expect(open('[{"id":"g","memberIds":["a"]}]', true).roster.loaded).toBe(true);
});
