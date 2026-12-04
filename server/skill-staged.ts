// Proposed learned-skill changes waiting for a person, kept beside the manifest and out of the bot's working directory.
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import { isSkillName } from "../shared/skill-md.ts";

/** Approval and enablement state stays outside the bot's working directory. */
export function skillStateDir(botId: string): string {
  return join(DATA_DIR, "skill-state", botId);
}


export type StagedSkillAction = "create" | "update" | "rename" | "delete";

export interface StagedSkillWrite {
  id: string;
  action: StagedSkillAction;
  /** The skill's name once the change applies: a rename's new name. */
  name: string;
  /** A rename's current name. */
  fromName?: string;
  gist: string;
  source: string;
  files: Array<{ path: string; content: string }>;
  sha256: string;
  referencesSha256?: string;
  warnings: string[];
  skippedFiles: string[];
  createdAt: string;
  /** Updates, renames and deletions fail closed if the live skill changed after the proposal was staged. */
  baseSha256?: string;
  baseAppliedStageId?: string;
}

export interface StagedStore {
  writes: Record<string, StagedSkillWrite>;
}

const stagedSkillWriteSchema = z.object({
  id: z.string(),
  action: z.enum(["create", "update", "rename", "delete"]),
  name: z.string().refine(isSkillName),
  fromName: z.string().refine(isSkillName).optional(),
  gist: z.string(),
  source: z.string(),
  files: z.array(z.object({ path: z.string(), content: z.string() })),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  referencesSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  warnings: z.array(z.string()),
  skippedFiles: z.array(z.string()),
  createdAt: z.string(),
  baseSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  baseAppliedStageId: z.string().optional(),
}).superRefine((entry, ctx) => {
  if (entry.action !== "create" && (!entry.baseSha256 || !entry.baseAppliedStageId)) {
    ctx.addIssue({ code: "custom", message: "changes to an existing skill require its reviewed base revision" });
  }
  if ((entry.action === "rename") !== (entry.fromName !== undefined)) {
    ctx.addIssue({ code: "custom", message: "a rename, and only a rename, names the skill it renames" });
  }
});
const stagedStoreSchema = z.object({ writes: z.record(z.string(), stagedSkillWriteSchema) });

function stagedPath(botId: string): string {
  return join(skillStateDir(botId), "staged.json");
}

/** `legacySkillsRoot` is the bot's skills folder, where stages once lived. */
export function readStaged(botId: string, legacySkillsRoot: string | null): StagedStore {
  const securePath = stagedPath(botId);
  if (existsSync(securePath)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(securePath, "utf8"));
      const result = stagedStoreSchema.safeParse(parsed);
      if (result.success) return result.data;
    } catch {
    }
    return { writes: {} };
  }

  if (!legacySkillsRoot) return { writes: {} };
  const legacyPath = join(legacySkillsRoot, "staged.json");
  if (!existsSync(legacyPath)) return { writes: {} };
  // Legacy stages were agent-writable with no trustworthy card binding: discard them.
  const empty: StagedStore = { writes: {} };
  writeStaged(botId, empty);
  try {
    rmSync(legacyPath, { force: true });
  } catch {
  }
  return empty;
}

export function writeStaged(botId: string, store: StagedStore): void {
  mkdirSync(skillStateDir(botId), { recursive: true, mode: 0o700 });
  writeFileAtomic(stagedPath(botId), `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
}
