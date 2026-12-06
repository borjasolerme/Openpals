// The sidecar's own state directory, never the harness's data folder.
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { FORMER_COMPANION_DIR_NAME } from "./former-names.ts";

/** ~/.openpals-companion. The folder a companion from before the rename left is moved there once; when it cannot be
 * moved it is used where it is, so the paired devices are never lost. */
export function defaultCompanionDir(
  home: string,
  exists: (path: string) => boolean = existsSync,
  move: (from: string, to: string) => void = renameSync,
): string {
  const current = join(home, ".openpals-companion");
  const former = join(home, FORMER_COMPANION_DIR_NAME);
  if (exists(current) || !exists(former)) return current;
  try {
    move(former, current);
    return current;
  } catch {
    return former;
  }
}

/** OPENPALS_COMPANION_DIR isolates a test rig from a real paired fleet. */
export const DATA_DIR = process.env.OPENPALS_COMPANION_DIR || defaultCompanionDir(homedir());

/** The paired fleet's hashes are an offline target, and the 0755/0644 defaults
 * would publish which phones someone owns to every account on the machine. */
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

export function ensureDataDir(): void {
  mkdirSync(DATA_DIR, { recursive: true, mode: DIR_MODE });
  // mkdirSync's mode applies only to a directory it creates.
  try {
    chmodSync(DATA_DIR, DIR_MODE);
  } catch {
  }
}

/**
 * Temp sibling, fsync, rename over the target: rename(2) is atomic on one
 * filesystem, so a crash never leaves a truncated device file, which would
 * read as empty and sign every phone out.
 */
export function writeFileAtomic(path: string, data: string): void {
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  let fd: number | null = null;
  try {
    // The mode goes on at creation, so the contents are never readable meanwhile.
    fd = openSync(tmp, "w", FILE_MODE);
    writeFileSync(fd, data);
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameSync(tmp, path);
  } catch (e) {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
      }
    }
    try {
      unlinkSync(tmp);
    } catch {
    }
    throw e;
  }
}
