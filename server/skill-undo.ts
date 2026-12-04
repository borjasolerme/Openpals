import {
  appliedSkillMatches, applyStagedSkillWrite, listSkills, rejectStagedSkillWrite, removeSkill, setSkillEnabled, stageSkillRenameOrDelete,
  stageSkillWrite, type StagedSkillAction, type StagedSkillWrite,
} from "./skills.ts";

type PreviousSkill = { skillMd: string; source: string; enabled?: boolean; references?: Array<{ path: string; content: string }> };

const CANNOT_UNDO = { error: "This change can't be undone here." };
const skillExists = (botId: string, name: string) => listSkills(botId).some((skill) => skill.name === name);

export function undoSkillWrite(
  botId: string,
  write: { stagedId: string; name: string; action: StagedSkillAction; fromName?: string; previous?: PreviousSkill },
): { undone: true } | { stale: true } | { error: string } {
  if (write.action === "delete") return restoreDeletedSkill(botId, write);
  if (!appliedSkillMatches(botId, write.name, write.stagedId)) return { stale: true };
  if (write.action === "create") {
    const removed = removeSkill(botId, write.name);
    return "error" in removed ? removed : { undone: true };
  }
  if (write.action === "rename") {
    if (!write.fromName) return CANNOT_UNDO;
    if (skillExists(botId, write.fromName)) return { stale: true };
    const staged = stageSkillRenameOrDelete(botId, { action: "rename", targetName: write.name, newName: write.fromName });
    return "error" in staged ? staged : appliedUndo(botId, staged);
  }
  if (!write.previous) return CANNOT_UNDO;
  const staged = stageSkillWrite(botId, {
    action: "update",
    targetName: write.name,
    files: [{ path: "SKILL.md", content: write.previous.skillMd }, ...(write.previous.references ?? [])],
    source: write.previous.source,
    keepReferences: false,
  });
  return "error" in staged ? staged : appliedUndo(botId, staged);
}

function appliedUndo(botId: string, staged: StagedSkillWrite): { undone: true } | { error: string } {
  const applied = applyStagedSkillWrite(botId, staged.id, {
    expectedSha256: staged.sha256,
    expectedReferencesSha256: staged.referencesSha256 ?? null,
  });
  if ("error" in applied) {
    rejectStagedSkillWrite(botId, staged.id);
    return applied;
  }
  return { undone: true };
}

function restoreDeletedSkill(botId: string, write: { name: string; previous?: PreviousSkill }): { undone: true } | { stale: true } | { error: string } {
  if (!write.previous) return CANNOT_UNDO;
  if (skillExists(botId, write.name)) return { stale: true };
  const staged = stageSkillWrite(botId, {
    action: "create",
    files: [{ path: "SKILL.md", content: write.previous.skillMd }, ...(write.previous.references ?? [])],
    source: write.previous.source,
  });
  if ("error" in staged) return staged;
  if (staged.name !== write.name) {
    rejectStagedSkillWrite(botId, staged.id);
    return CANNOT_UNDO;
  }
  const restored = appliedUndo(botId, staged);
  if ("error" in restored || write.previous.enabled !== false) return restored;
  const off = setSkillEnabled(botId, write.name, false);
  return "error" in off ? off : restored;
}
