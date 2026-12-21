// Codex drops the audio a tool returns ("audio content omitted because you do not support audio input") when the
// model list it downloaded, CODEX_HOME/models_cache.json, lists the turn's model without audio input. That list leaves
// audio off models whose API takes it, so a turn on one of them gets a copy of the list that adds it.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { codexHome } from "./codex-identity.ts";

/** OpenRouter lists audio input for openai/gpt-6.3-astra (2026-12-21), and on a ChatGPT plan it heard a spoken word
 * across two turns of one session. The other models in the list take no audio there. */
export const AUDIO_INPUT_MODELS: ReadonlySet<string> = new Set(["gpt-6.3-astra"]);

type CatalogModel = { slug?: unknown; input_modalities?: unknown };

/** `-c model_catalog_json=…` for a turn on a model that takes audio; nothing for any other model, or without a list. */
export function codexAudioCatalogArgs(model: string | null, env: Record<string, string | undefined>, directory: string): string[] {
  if (!model || !AUDIO_INPUT_MODELS.has(model)) return [];
  const home = codexHome(env);
  if (!home) return [];
  let models: CatalogModel[];
  try {
    const cache = JSON.parse(readFileSync(join(home, "models_cache.json"), "utf8")) as { models?: unknown };
    if (!Array.isArray(cache.models)) return [];
    models = cache.models as CatalogModel[];
  } catch {
    return [];
  }
  if (!models.some((entry) => entry?.slug === model)) return [];
  const listed = models.map((entry) => {
    const inputs = entry?.input_modalities;
    if (typeof entry?.slug !== "string" || !AUDIO_INPUT_MODELS.has(entry.slug) || !Array.isArray(inputs) || inputs.includes("audio")) return entry;
    return { ...entry, input_modalities: [...inputs, "audio"] };
  });
  const text = JSON.stringify({ models: listed });
  const name = `${createHash("sha256").update(text).digest("hex").slice(0, 16)}.json`;
  const file = join(directory, name);
  try {
    if (!existsSync(file)) {
      mkdirSync(directory, { recursive: true });
      const temporary = `${file}.${process.pid}.tmp`;
      writeFileSync(temporary, text);
      renameSync(temporary, file);
      for (const old of readdirSync(directory)) if (old !== name && old.endsWith(".json")) rmSync(join(directory, old), { force: true });
    }
  } catch {
    return [];
  }
  return ["-c", `model_catalog_json=${JSON.stringify(file)}`];
}
