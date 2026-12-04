import { existsSync } from "node:fs";
import path from "node:path";

export const DATA_DIR_NAME = ".openpals";
/** Installs made before the rename keep their data here, and keep using it. */
export const LEGACY_DATA_DIR_NAME = ".openmausbot";

export const URL_SCHEME = "openpals";
/** Links written before the rename still open. */
export const URL_SCHEMES = Object.freeze([URL_SCHEME, "openmausbot"]);

/** `~/.openpals`, unless only the folder an earlier install made, `~/.openmausbot`, exists: then that one, untouched.
 * Never both: a folder is picked whole, and nothing is moved or copied. */
export function defaultDataDir(home, exists = existsSync) {
  const current = path.join(home, DATA_DIR_NAME);
  const legacy = path.join(home, LEGACY_DATA_DIR_NAME);
  return !exists(current) && exists(legacy) ? legacy : current;
}

/** OMB_DATA_DIR (or OPENPALS_DATA_DIR, once adoptOpenpalsEnv ran) wins; an empty value counts as unset. */
export function resolveDataDir(env, home, exists = existsSync) {
  return env.OMB_DATA_DIR || defaultDataDir(home, exists);
}

/** True for either default folder: a path given explicitly that is one of them is still the default workspace. */
export function isDefaultDataDir(dir, home, pathApi = path) {
  const resolved = pathApi.resolve(dir);
  return resolved === pathApi.join(home, DATA_DIR_NAME) || resolved === pathApi.join(home, LEGACY_DATA_DIR_NAME);
}

const OPENPALS_PREFIX = "OPENPALS_";
const LEGACY_HEADLESS_NAMES = new Set(["URL", "TOKEN", "MCP_TIMEOUT_MS"]);
/** Settings the server reads under their OPENPALS_ name, which have no OMB_ spelling to move into. */
export const OPENPALS_NATIVE_ENV = Object.freeze(["OPENPALS_SECRETS_FILE", "OPENPALS_LOGINS_KEY", "OPENPALS_LOGINS_KEY_FILE"]);

/** The name the code reads for an OPENPALS_ setting: OMB_<rest>, or OPENMAUSBOT_<rest> for the headless CLI's own. */
export function legacyEnvName(name) {
  if (!name.startsWith(OPENPALS_PREFIX) || OPENPALS_NATIVE_ENV.includes(name)) return null;
  const rest = name.slice(OPENPALS_PREFIX.length);
  if (!rest) return null;
  return LEGACY_HEADLESS_NAMES.has(rest) ? `OPENMAUSBOT_${rest}` : `OMB_${rest}`;
}

/** Moves every OPENPALS_X into the OMB_X (or OPENMAUSBOT_X) the code reads, overriding it, and deletes the OPENPALS_
 * name. Security: deleting it keeps the existing OMB_ filters (the bot box, credential stripping) the only gate a
 * setting or key passes on its way to a child process. */
export function adoptOpenpalsEnv(env) {
  for (const name of Object.keys(env)) {
    const legacy = legacyEnvName(name);
    if (!legacy) continue;
    const value = env[name];
    delete env[name];
    if (value !== undefined) env[legacy] = value;
  }
  return env;
}
