import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseToml } from "../toml-lite.ts";
import { codexToolSurfaceArgs } from "./codex-tool-surface.ts";
import { codexVideoToolArgs } from "./codex-video-tool.ts";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function codexEnv(toml?: string) {
  const dir = mkdtempSync(join(tmpdir(), "codex-video-"));
  dirs.push(dir);
  if (toml !== undefined) writeFileSync(join(dir, "config.toml"), toml);
  return { CODEX_HOME: dir };
}

const turn = { model: "gpt-6.3-astra", ownLogin: true, scoped: false };
const appsIn = (args: string[]) => parseToml(args.find((arg) => arg.startsWith("apps="))!).apps;

describe("codexVideoToolArgs", () => {
  it("turns on the video app and no other", () => {
    const args = codexVideoToolArgs(turn, codexEnv());
    expect(args).toContain("features.apps=true");
    expect(appsIn(args)).toEqual({ _default: { enabled: false }, connector_openai_video_tool: { enabled: true } });
  });

  it("keeps off the apps that config.toml sets up on their own", () => {
    const env = codexEnv('[apps.connector_mail]\ndefault_tools_approval_mode = "approve"\n\n[apps.connector_openai_video_tool]\nenabled = false\n');
    expect(appsIn(codexVideoToolArgs(turn, env))).toEqual({
      _default: { enabled: false }, connector_mail: { enabled: false }, connector_openai_video_tool: { enabled: true },
    });
  });

  it("adds nothing for another sign-in, a bot limited to chosen tools, or a model that cannot hear", () => {
    const env = codexEnv();
    expect(codexVideoToolArgs({ ...turn, ownLogin: false }, env)).toEqual([]);
    expect(codexVideoToolArgs({ ...turn, scoped: true }, env)).toEqual([]);
    expect(codexVideoToolArgs({ ...turn, model: "gpt-6.2-sol" }, env)).toEqual([]);
    expect(codexVideoToolArgs({ ...turn, model: null }, env)).toEqual([]);
  });

  it("replaces the setting that turns every app off, so the two never meet in one command", () => {
    const argv = codexToolSurfaceArgs(codexVideoToolArgs(turn, codexEnv()));
    expect(argv.filter((arg) => arg.startsWith("features.apps="))).toEqual(["features.apps=true"]);
  });
});
