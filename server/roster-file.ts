import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { OwnedFile } from "./atomic.ts";

function readableRecord(entry: unknown, room: boolean): boolean {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  const { id, memberIds, tasks, dm } = entry as { id?: unknown; memberIds?: unknown; tasks?: unknown; dm?: unknown };
  if (typeof id !== "string" || !id) return false;
  if (room && !(Array.isArray(memberIds) && memberIds.every((member) => typeof member === "string"))) return false;
  if (tasks === undefined || tasks === null || (room && dm)) return true;
  return Array.isArray(tasks) && tasks.every((task) => task && typeof task === "object" && typeof task.threadId === "string" && task.threadId);
}

/** The bots or rooms a file holds. A missing file is a new place and reads as empty; one that is there but cannot be
 * read is `unreadable`, and is never overwritten, so its records can still be repaired. */
export function loadRoster<T>(file: OwnedFile, { room = false } = {}): { list: T[]; loaded: boolean; unreadable: boolean } {
  try {
    const text = readFileSync(file.path, "utf8"), list: unknown = JSON.parse(text);
    if (!Array.isArray(list) || !list.every((entry) => readableRecord(entry, room))) throw new Error("not a list of records");
    file.loaded(text);
    return { list, loaded: true, unreadable: false };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { list: [], loaded: false, unreadable: false };
    const name = basename(file.path);
    console.warn(`store: ${name} could not be read (${error instanceof SyntaxError ? "damaged JSON" : (error as Error).message}); it is left as it is, and nothing is saved over it`);
    file.refuseWrites(`${name} could not be read at startup, so it will not be overwritten. Repair or restore it, then restart Openpals.`);
    return { list: [], loaded: false, unreadable: true };
  }
}
