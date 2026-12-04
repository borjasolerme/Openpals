// The owner's time zone, from their app's presence pings, so the dates a routine's checks and the extractor read fall
// on the owner's day. Kept on disk: a check at night, with no app open, still knows.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { writeFileAtomic } from "../atomic.ts";
import { validZone } from "./check-plan.ts";

export const OWNER_TIME_ZONE_FILE = "owner-time-zone.json";
const fileSchema = z.object({ version: z.literal(1), timeZone: z.string().max(128) });

export function createOwnerTimeZone(deps: { dataDir: string; hostTimeZone(): string | undefined }) {
  const file = join(deps.dataDir, OWNER_TIME_ZONE_FILE);
  let saved: string | undefined;
  try {
    const parsed = fileSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    if (parsed.success) saved = validZone(parsed.data.timeZone);
  } catch {
    saved = undefined;
  }
  return {
    heard(zone: string | undefined): void {
      const valid = validZone(zone);
      if (!valid || valid === saved) return;
      saved = valid;
      try {
        writeFileAtomic(file, `${JSON.stringify({ version: 1, timeZone: valid })}\n`, { mode: 0o600 });
      } catch (error) {
        console.warn(`time zone: could not save ${file}: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    /** The computer's own zone until an app of the owner's reports theirs. */
    timeZone: (): string | undefined => saved ?? deps.hostTimeZone(),
  };
}

export type OwnerTimeZone = ReturnType<typeof createOwnerTimeZone>;
