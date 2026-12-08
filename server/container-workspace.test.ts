import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { workspacePreparationDockerfile } from "./container-workspace.ts";

const GUEST = "/guest/workspace";
const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "openpals-workspace-prepare-"));
  temporary.push(dir);
  return dir;
};

function prepareScript(dir: string, workspace: string): string {
  const dockerfile = workspacePreparationDockerfile(GUEST);
  const end = dockerfile.indexOf("> /usr/local/bin/prepare-openpals-workspace.sh");
  expect(end).toBeGreaterThan(-1);
  const script = join(dir, "prepare.sh");
  const bootId = join(dir, "boot-id");
  const initStat = join(dir, "init-stat");
  if (!existsSync(bootId)) {
    writeFileSync(bootId, "synthetic-boot");
    writeFileSync(initStat, ["1 (container init) S", ...Array(18).fill(0), 123, 0].join(" "));
  }
  const printf = dockerfile.slice("RUN ".length, end).replaceAll(GUEST, workspace)
    .replaceAll("/proc/sys/kernel/random/boot_id", bootId).replaceAll("/proc/1/stat", initStat);
  execFileSync("/bin/sh", ["-c", `${printf} > '${script}'`]);
  return script;
}

const runPrepare = (script: string, home: string) => execFileSync("/bin/sh", [script], { env: { PATH: process.env.PATH, HOME: home } });

describe.skipIf(process.platform === "win32")("the desktop's start-up script moves home profiles into the workspace", () => {
  it("moves a first-run profile into the workspace and points home at it", () => {
    const dir = scratch();
    const home = join(dir, "home");
    const workspace = join(dir, "workspace");
    mkdirSync(join(home, ".mozilla", "firefox"), { recursive: true });
    writeFileSync(join(home, ".mozilla", "firefox", "profiles.ini"), "[Profile0]\nPath=abc.default-esr\n");
    mkdirSync(workspace);
    runPrepare(prepareScript(dir, workspace), home);
    const durable = join(workspace, ".browser-profiles", "mozilla");
    expect(readlinkSync(join(home, ".mozilla"))).toBe(durable);
    expect(readFileSync(join(durable, "firefox", "profiles.ini"), "utf8")).toContain("abc.default-esr");
    expect(readlinkSync(join(home, ".config", "google-chrome"))).toBe(join(workspace, ".browser-profiles", "google-chrome"));
    expect(readlinkSync(join(home, ".local"))).toBe(join(workspace, ".desktop-apps", "local"));
  });

  it("recovers a home copy left incomplete by an interrupted copy instead of deleting it", () => {
    const dir = scratch();
    const home = join(dir, "home");
    const workspace = join(dir, "workspace");
    mkdirSync(join(home, ".local", "share", "applications"), { recursive: true });
    writeFileSync(join(home, ".local", "share", "applications", "only-in-home.desktop"), "home");
    writeFileSync(join(home, ".local", "share", "bookmarks"), "home bookmarks");
    mkdirSync(join(workspace, ".desktop-apps", "local", "share"), { recursive: true });
    writeFileSync(join(workspace, ".desktop-apps", "local", "share", "partial-from-killed-copy"), "partial");
    runPrepare(prepareScript(dir, workspace), home);
    const durable = join(workspace, ".desktop-apps", "local");
    expect(readFileSync(join(durable, "share", "applications", "only-in-home.desktop"), "utf8")).toBe("home");
    expect(readFileSync(join(durable, "share", "bookmarks"), "utf8")).toBe("home bookmarks");
    expect(readFileSync(join(durable, "share", "partial-from-killed-copy"), "utf8")).toBe("partial");
    expect(lstatSync(join(home, ".local")).isSymbolicLink()).toBe(true);
  });

  it("moves a home copy aside rather than deleting it when the workspace copy differs, and never overwrites a differing workspace file", () => {
    const dir = scratch();
    const home = join(dir, "home");
    const workspace = join(dir, "workspace");
    mkdirSync(join(home, ".local", "share"), { recursive: true });
    writeFileSync(join(home, ".local", "share", "bookmarks"), "newer home version");
    mkdirSync(join(workspace, ".desktop-apps", "local", "share"), { recursive: true });
    writeFileSync(join(workspace, ".desktop-apps", "local", "share", "bookmarks"), "workspace version");
    runPrepare(prepareScript(dir, workspace), home);
    expect(readFileSync(join(workspace, ".desktop-apps", "local", "share", "bookmarks"), "utf8")).toBe("workspace version");
    expect(lstatSync(join(home, ".local")).isSymbolicLink()).toBe(true);
    const aside = readdirSync(workspace).find((name) => name.startsWith("unmerged-local-"));
    expect(aside).toBeDefined();
    expect(readFileSync(join(workspace, aside!, "share", "bookmarks"), "utf8")).toBe("newer home version");
  });

  it("keeps a home path that is a regular file instead of deleting it silently", () => {
    const dir = scratch();
    const home = join(dir, "home");
    const workspace = join(dir, "workspace");
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, ".mozilla"), "saved file, not a profile");
    runPrepare(prepareScript(dir, workspace), home);
    expect(readFileSync(join(workspace, ".browser-profiles", "mozilla", ".mozilla"), "utf8")).toBe("saved file, not a profile");
    expect(lstatSync(join(home, ".mozilla")).isSymbolicLink()).toBe(true);
  });
});
