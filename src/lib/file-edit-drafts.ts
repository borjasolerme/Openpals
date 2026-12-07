import type { StagedFile } from "./file-stage";

/** An edit not saved yet, and the version of the file it started from. */
export interface FileEditDraft { text: string; version: string | null }

const PREFIX = "openpals-file-edit:";
const memory = new Map<string, FileEditDraft>();

function draftKey(file: Pick<StagedFile, "path" | "message">): string {
  return `${PREFIX}${file.message.threadId}:${file.message.messageId}:${file.path}`;
}

// With storage blocked the localStorage getter itself throws, and `typeof` doesn't shield it.
function storage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function parsed(raw: string | null | undefined): FileEditDraft | null {
  try {
    const value = raw ? JSON.parse(raw) as Partial<FileEditDraft> : null;
    return value && typeof value.text === "string" && (value.version === null || typeof value.version === "string")
      ? { text: value.text, version: value.version }
      : null;
  } catch {
    return null;
  }
}

export function readFileEditDraft(file: Pick<StagedFile, "path" | "message">): FileEditDraft | null {
  const key = draftKey(file);
  if (memory.has(key)) return memory.get(key)!;
  try {
    return parsed(storage()?.getItem(key));
  } catch {
    return null;
  }
}

/** Kept in memory as well, so a full quota or blocked storage still keeps the edit for as long as the window lives. */
export function writeFileEditDraft(file: Pick<StagedFile, "path" | "message">, draft: FileEditDraft): void {
  const key = draftKey(file);
  memory.set(key, draft);
  try {
    storage()?.setItem(key, JSON.stringify(draft));
  } catch {
    try { storage()?.removeItem(key); } catch { return; }
  }
}

export function clearFileEditDraft(file: Pick<StagedFile, "path" | "message">): void {
  const key = draftKey(file);
  memory.delete(key);
  try { storage()?.removeItem(key); } catch { return; }
}
