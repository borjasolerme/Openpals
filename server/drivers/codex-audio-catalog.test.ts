import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { codexAudioCatalogArgs } from "./codex-audio-catalog.ts";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function home(models: unknown) {
  const root = mkdtempSync(join(tmpdir(), "codex-audio-"));
  dirs.push(root);
  const codex = join(root, "codex");
  mkdirSync(codex);
  writeFileSync(join(codex, "models_cache.json"), JSON.stringify({ fetched_at: "2026-12-21T18:08:05Z", models }));
  return { env: { CODEX_HOME: codex }, out: join(root, "catalog") };
}

const astra = { slug: "gpt-6.3-astra", input_modalities: ["text", "image"], context_window: 258400 };
const sol = { slug: "gpt-6.2-sol", input_modalities: ["text", "image"] };

describe("the model list a Codex turn gets for audio", () => {
  it("adds audio to a model that takes it, keeps every other model and field as Codex listed them", () => {
    const { env, out } = home([astra, sol]);
    const args = codexAudioCatalogArgs("gpt-6.3-astra", env, out);
    expect(args[0]).toBe("-c");
    const file = JSON.parse(args[1]!.slice("model_catalog_json=".length)) as string;
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ models: [{ ...astra, input_modalities: ["text", "image", "audio"] }, sol] });
  });

  it("changes nothing for a model without audio input, or when Codex has no list or does not list the model", () => {
    const { env, out } = home([astra, sol]);
    expect(codexAudioCatalogArgs("gpt-6.2-sol", env, out)).toEqual([]);
    expect(codexAudioCatalogArgs(null, env, out)).toEqual([]);
    expect(codexAudioCatalogArgs("gpt-6.3-astra", { CODEX_HOME: join(out, "missing") }, out)).toEqual([]);
    expect(codexAudioCatalogArgs("gpt-6.3-astra", home([sol]).env, out)).toEqual([]);
    expect(codexAudioCatalogArgs("gpt-6.3-astra", { CODEX_HOME: "relative/codex" }, out)).toEqual([]);
  });

  it("follows a newer list from Codex and keeps only the current copy", () => {
    const { env, out } = home([astra, sol]);
    const first = codexAudioCatalogArgs("gpt-6.3-astra", env, out);
    expect(codexAudioCatalogArgs("gpt-6.3-astra", env, out)).toEqual(first);
    writeFileSync(join(env.CODEX_HOME, "models_cache.json"), JSON.stringify({ models: [astra] }));
    const next = codexAudioCatalogArgs("gpt-6.3-astra", env, out);
    expect(next).not.toEqual(first);
    expect(readdirSync(out)).toHaveLength(1);
  });
});
