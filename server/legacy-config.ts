import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { currentEnvName } from "../electron/former-names.mjs";
import { writeFileAtomic } from "./atomic.ts";
import { parseJson, type JsonObject } from "./schema.ts";

const jsonObjectSchema = z.record(z.string(), z.json());

/** One engine's entry with the variables it names (`config.apiKeyEnv`, the keys of `environment`) under their current
 * names; a value already saved under the current name wins. */
function withCurrentEnvNames(entry: JsonObject): JsonObject {
  const next: JsonObject = { ...entry };
  const settings = jsonObjectSchema.safeParse(entry.config);
  if (settings.success && typeof settings.data.apiKeyEnv === "string") {
    next.config = { ...settings.data, apiKeyEnv: currentEnvName(settings.data.apiKeyEnv) };
  }
  const environment = jsonObjectSchema.safeParse(entry.environment);
  if (environment.success) {
    const renamed: JsonObject = {};
    for (const [name, value] of Object.entries(environment.data)) if (currentEnvName(name) !== name) renamed[currentEnvName(name)] = value;
    for (const [name, value] of Object.entries(environment.data)) if (currentEnvName(name) === name) renamed[name] = value;
    next.environment = renamed;
  }
  return next;
}

/** Renames `features.skillRecorder` to `features.skillAuthoring`; drops `localVm`, the settings of the removed private
 * desktops; gives the variables an engine entry names their current names. */
function migratedConfig(config: JsonObject): { config: JsonObject; changes: string[] } {
  const next: JsonObject = { ...config };
  const changes: string[] = [];
  const instances = jsonObjectSchema.safeParse(next.instances);
  if (instances.success) {
    const renamed: JsonObject = {};
    for (const [id, entry] of Object.entries(instances.data)) {
      const parsed = jsonObjectSchema.safeParse(entry);
      renamed[id] = parsed.success ? withCurrentEnvNames(parsed.data) : entry;
    }
    if (JSON.stringify(renamed) !== JSON.stringify(instances.data)) {
      next.instances = renamed;
      changes.push("engine settings renamed to the OPENPALS_ variables");
    }
  }
  const features = jsonObjectSchema.safeParse(next.features);
  if (features.success && Object.hasOwn(features.data, "skillRecorder")) {
    const renamed: JsonObject = { ...features.data };
    if (!Object.hasOwn(renamed, "skillAuthoring")) renamed.skillAuthoring = renamed.skillRecorder === true;
    delete renamed.skillRecorder;
    next.features = renamed;
    changes.push(`features.skillRecorder renamed to features.skillAuthoring (${String(renamed.skillAuthoring)})`);
  }
  if (Object.hasOwn(next, "localVm")) {
    delete next.localVm;
    changes.push("localVm dropped");
  }
  return { config: next, changes };
}

/** Rewrites config.json in place when it still carries a retired setting. */
export function migrateLegacyConfig(dataDir: string): void {
  const p = join(dataDir, "config.json");
  try {
    if (!existsSync(p)) return;
    const disk = jsonObjectSchema.safeParse(parseJson(readFileSync(p, "utf8")));
    if (!disk.success) return;
    const { config, changes } = migratedConfig(disk.data);
    if (!changes.length) return;
    writeFileAtomic(p, JSON.stringify(config, null, 2), { mode: 0o600 });
    console.log(`[config] ${changes.join("; ")}`);
  } catch (error) {
    console.error(`[config] could not migrate config.json: ${error instanceof Error ? error.message : String(error)}`);
  }
}
