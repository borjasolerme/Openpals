import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { readFileNoFollow } from "./imported-skills.ts";
import { SKILL_FOLDER_LIMITS, skillFilePathProblem } from "./skill-folder.ts";

export interface SkillDownloadFile {
  path: string;
  content: Buffer;
  executable: boolean;
}

/** Every file in a skill's folder, the way an import would take it: no links, hidden or generated folders, or files
 * past the import limits. Null when the folder has no SKILL.md or cannot be read. */
export function skillFolderFiles(folder: string): SkillDownloadFile[] | null {
  const files: SkillDownloadFile[] = [];
  let bytes = 0;
  const walk = (relativeDir: string): void => {
    for (const name of readdirSync(join(folder, relativeDir)).sort()) {
      const path = relativeDir ? `${relativeDir}/${name}` : name;
      const stat = lstatSync(join(folder, path));
      if (skillFilePathProblem(path, stat.isDirectory())) continue;
      if (stat.isDirectory()) {
        walk(path);
        continue;
      }
      if (!stat.isFile() || stat.size > SKILL_FOLDER_LIMITS.fileBytes) continue;
      if (files.length >= SKILL_FOLDER_LIMITS.files || bytes + stat.size > SKILL_FOLDER_LIMITS.bytes) continue;
      const content = readFileNoFollow(join(folder, path));
      if (!content) continue;
      files.push({ path, content, executable: (stat.mode & 0o111) !== 0 });
      bytes += content.length;
    }
  };
  try {
    walk("");
  } catch {
    return null;
  }
  return files.some((file) => file.path === "SKILL.md") ? files : null;
}
