import { statfs } from "node:fs/promises";
import { hostname } from "node:os";

import type { Notification } from "../../shared/notification.ts";
import { serverLine } from "../server-lines.ts";

const GB = 1024 ** 3;
/** Below this, a day of a bot's downloads or a video can fill the disk, and every save on the server then fails. */
const LOW_BYTES = 5 * GB;
/** Above this the disk has recovered, and running low again is news. */
const RECOVERED_BYTES = 8 * GB;
const CHECK_EVERY_MS = 30 * 60_000;
const REMIND_EVERY_MS = 3 * 24 * 60 * 60_000;

export interface LowDiskNoticeDeps {
  dir: string;
  tell(freeGb: string): void;
  freeBytes?(dir: string): Promise<number>;
  now?(): number;
}

async function diskFree(dir: string): Promise<number> {
  const disk = await statfs(dir);
  return Number(disk.bavail) * Number(disk.bsize);
}

export function createLowDiskNotice({ dir, tell, freeBytes = diskFree, now = Date.now }: LowDiskNoticeDeps) {
  let toldAt: number | null = null;
  const check = async (): Promise<void> => {
    let free: number;
    try { free = await freeBytes(dir); } catch { return; }
    if (free >= RECOVERED_BYTES) toldAt = null;
    if (free >= LOW_BYTES || (toldAt !== null && now() - toldAt < REMIND_EVERY_MS)) return;
    toldAt = now();
    tell((free / GB).toFixed(1));
  };
  return {
    check,
    start(): void {
      setTimeout(() => void check(), 60_000).unref();
      setInterval(() => void check(), CHECK_EVERY_MS).unref();
    },
  };
}

/** A notification opens a conversation, so this one opens `bot`'s. */
export function lowDiskNotification(bot: { id: string; threadId: string } | undefined, free: string, language: string): Notification | null {
  if (!bot) return null;
  return {
    kind: "notice", botId: bot.id, botName: "Openpals", threadId: bot.threadId,
    title: serverLine(language, "server.notify.lowDisk"),
    body: serverLine(language, "server.notify.lowDiskBody", { computer: hostname().replace(/\.local$/, ""), free }),
  };
}
