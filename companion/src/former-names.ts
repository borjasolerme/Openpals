// The companion is built on its own, so it keeps its own list: the only file here that spells a name from before the
// app was called Openpals.

/** Where a companion from before the rename kept its paired devices. */
export const FORMER_COMPANION_DIR_NAME = ".openmausbot-companion";

const FORMER_ENV_PREFIXES = ["OPENMAUSBOT_", "OPENMAUS_", "OMB_"];

/** Moves every setting written under a former prefix to its OPENPALS_ name, which wins when both are set. */
export function adoptFormerEnv(env: Record<string, string | undefined>): void {
  for (const name of Object.keys(env)) {
    const former = FORMER_ENV_PREFIXES.find((prefix) => name.startsWith(prefix) && name.length > prefix.length);
    if (!former) continue;
    const current = `OPENPALS_${name.slice(former.length)}`;
    const value = env[name];
    delete env[name];
    if (value !== undefined && env[current] === undefined) env[current] = value;
  }
}
