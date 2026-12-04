import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { skillFolderFiles } from "./skill-download.ts";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function folderWith(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), "skill-download-"));
  folders.push(folder);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(folder, path, ".."), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return folder;
}

describe("the files a skill download takes", () => {
  it("takes every file in nested folders and keeps scripts runnable", () => {
    const folder = folderWith({ "SKILL.md": "# Skill\n", "references/api/endpoints.md": "# Endpoints\n", "scripts/run.py": "print(1)\n" });
    chmodSync(join(folder, "scripts", "run.py"), 0o755);
    expect(skillFolderFiles(folder)?.map(({ path, executable }) => ({ path, executable }))).toEqual([
      { path: "SKILL.md", executable: false },
      { path: "references/api/endpoints.md", executable: false },
      { path: "scripts/run.py", executable: true },
    ]);
  });

  it("leaves out links, hidden files and generated folders, as an import would", () => {
    const folder = folderWith({ "SKILL.md": "# Skill\n", ".env": "SECRET=1\n", "node_modules/x/index.js": "x\n", "notes.md": "# Notes\n" });
    symlinkSync("/etc/hosts", join(folder, "hosts.md"));
    expect(skillFolderFiles(folder)?.map((file) => file.path)).toEqual(["SKILL.md", "notes.md"]);
  });

  it("is nothing for a folder without SKILL.md or one that is gone", () => {
    expect(skillFolderFiles(folderWith({ "notes.md": "# Notes\n" }))).toBeNull();
    expect(skillFolderFiles(join(tmpdir(), "no-such-skill-folder"))).toBeNull();
  });
});
