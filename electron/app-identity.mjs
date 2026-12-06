import { existsSync } from "node:fs";
import path from "node:path";

import { FORMER_DATA_DIR_NAME, FORMER_URL_SCHEME } from "./former-names.mjs";

export const DATA_DIR_NAME = ".openpals";

/** The background server `openpals service install` sets up: its launchd label and its systemd unit. */
export const SERVICE_LAUNCHD_LABEL = "com.openpals.serve";
export const SERVICE_SYSTEMD_UNIT = "openpals";

/** Links written before the rename still open. */
export const URL_SCHEMES = Object.freeze(["openpals", FORMER_URL_SCHEME]);

/** `~/.openpals`, unless only the folder made under the former name exists: then that one, as it is. That is the case
 * while a server from before the rename still runs on it; otherwise adoptFormerDataDir has already moved it. */
export function defaultDataDir(home, exists = existsSync) {
  const current = path.join(home, DATA_DIR_NAME);
  const former = path.join(home, FORMER_DATA_DIR_NAME);
  return !exists(current) && exists(former) ? former : current;
}

/** OPENPALS_DATA_DIR wins; an empty value counts as unset. */
export function resolveDataDir(env, home, exists = existsSync) {
  return env.OPENPALS_DATA_DIR || defaultDataDir(home, exists);
}

/** True for either default folder: a path given explicitly that is one of them is still the default workspace. */
export function isDefaultDataDir(dir, home, pathApi = path) {
  const resolved = pathApi.resolve(dir);
  return resolved === pathApi.join(home, DATA_DIR_NAME) || resolved === pathApi.join(home, FORMER_DATA_DIR_NAME);
}
