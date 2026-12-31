import { unlinkSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR, EVENTS_DIR, NATIVE_DIR } from "./config.ts";

export const messagesFile = (threadId: string) => join(DATA_DIR, `messages-${threadId}.json`);

export function removeThreadFiles(threadId: string): void {
  for (const file of [
    messagesFile(threadId),
    `${messagesFile(threadId)}.imported`,
    join(EVENTS_DIR, `${threadId}.ndjson`),
    join(NATIVE_DIR, `${threadId}.ndjson`),
  ]) {
    try {
      unlinkSync(file);
    } catch {}
  }
}
