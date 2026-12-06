// The only file that spells the names this app had before it was called Openpals. Everything else uses the current
// names; an install, a saved file or a client made under an old name is read through here.

const ENV_PREFIX = "OPENPALS_";
const FORMER_ENV_PREFIXES = Object.freeze(["OPENMAUSBOT_", "OPENMAUS_", "OMB_"]);

/** The name the code reads for a setting written under a former prefix, or the name itself. */
export function currentEnvName(name) {
  const former = FORMER_ENV_PREFIXES.find((prefix) => name.startsWith(prefix) && name.length > prefix.length);
  return former ? `${ENV_PREFIX}${name.slice(former.length)}` : name;
}

/** How a setting may still be written in a file or a mounted secret made for a former name. */
export function formerEnvNames(name) {
  if (!name.startsWith(ENV_PREFIX)) return [];
  return FORMER_ENV_PREFIXES.map((prefix) => `${prefix}${name.slice(ENV_PREFIX.length)}`);
}

/** Moves every setting written under a former prefix to its OPENPALS_ name, which wins when both are set.
 * Security: the former name is deleted, so the OPENPALS_ filters (the bot box, credential stripping) are the only
 * gate a setting or key passes on its way to a child process. */
export function adoptFormerEnv(env) {
  for (const name of Object.keys(env)) {
    const current = currentEnvName(name);
    if (current === name) continue;
    const value = env[name];
    delete env[name];
    if (value !== undefined && env[current] === undefined) env[current] = value;
  }
  return env;
}

export const FORMER_DATA_DIR_NAME = ".openmausbot";
/** The lock a server from before the rename holds on its data folder, and the folder its delegated child's lock is in. */
export const FORMER_LEASE_NAME = "openmausbot-server.lease";
export const FORMER_CHILD_LEASE_DIR = ".openmausbot-server-child";

export const FORMER_URL_SCHEME = "openmausbot";

const FORMER_STORAGE_PREFIXES = Object.freeze([["openmausbot.", "openpals."], ["omb-", "openpals-"], ["omb.", "openpals."], ["omb:", "openpals:"]]);

/** The key the page reads for a browser-storage key saved under a former prefix, or the key itself. */
export function currentStorageKey(key) {
  const renamed = FORMER_STORAGE_PREFIXES.find(([former]) => key.startsWith(former));
  return renamed ? `${renamed[1]}${key.slice(renamed[0].length)}` : key;
}

/** What the app and its own tool servers were called in text and tool names that conversations already hold. */
export const FORMER_APP_NAME = "OpenMausBot";
export const FORMER_TOOL_SERVER_NAMES = Object.freeze(["omb", "openmausbot"]);
/** The tag of a room goal's private envelope, as event logs from before the rename hold it. */
export const FORMER_GOAL_TAG = "openmaus-goal";
/** How a quoted passage was marked in a message. */
export const FORMER_CITATION_MARKER = "omb-citation-v1";

/** Where a bot's one-day secrets were kept inside its workspace. Security: files still there stay as private as today's. */
export const FORMER_SECRET_FOLDER = ".openmausbot-secrets";
/** How a conversation's engine was marked as started outside the app. */
export const FORMER_EXTERNAL_CONTEXT_PREFIX = "__openmaus_external_context__:";
/** The prefix of the user id an install made for itself at Composio, which still holds that install's connected apps. */
export const FORMER_COMPOSIO_USER_PREFIX = "openmausbot_";
/** The prefix of the browser session cookie; the rest of the name is unchanged. */
export const FORMER_SESSION_COOKIE_PREFIX = "omb_session_";

const FORMAT_PREFIX = "openpals.";
const FORMER_FORMAT_PREFIX = "openmaus.";

/** The id a reader expects for a file format id written before the rename, or the value itself. */
export function currentFormatId(id) {
  return typeof id === "string" && id.startsWith(FORMER_FORMAT_PREFIX) ? `${FORMAT_PREFIX}${id.slice(FORMER_FORMAT_PREFIX.length)}` : id;
}

/** A parsed file as its reader expects it: the same value unless its `format` is a former id. */
export function withCurrentFormat(document) {
  if (!document || typeof document !== "object" || Array.isArray(document)) return document;
  const format = currentFormatId(document.format);
  return format === document.format ? document : { ...document, format };
}

/** The endings of the package, team backup and team files an earlier version wrote, and of its whole-workspace backup. */
export const FORMER_TEAM_FILE_EXTENSION = ".mausteam.json";
export const FORMER_WORKSPACE_BACKUP_EXTENSION = ".ombbackup";
/** The first bytes of an encrypted workspace backup made before the rename. They are part of what its key signs. */
export const FORMER_WORKSPACE_BACKUP_MAGIC = "OMB-WORKSPACE-1\n";

/** The header an outside service may still send a webhook's secret in. */
export const FORMER_WEBHOOK_SECRET_HEADER = "x-openmaus-secret";
/** The header a desktop app from before the rename sends the secret of the computer it lends in. */
export const FORMER_COMPUTER_SECRET_HEADER = "x-omb-computer-secret";
/** The record that marks a Chrome profile folder as one the app made. */
export const FORMER_BROWSER_PROFILE_RECORD = "omb-profile.json";
/** Where turn checkpoints pinned commits in a project's repository. */
export const FORMER_CHECKPOINT_REFS = "refs/omb-live/";
/** The prefix of the model ids the app added to Droid's own settings file. */
export const FORMER_DROID_MODEL_PREFIX = "custom:openmausbot-";
/** The folder beside the system's app data that held the watchdog's findings. */
export const FORMER_SENTINEL_FOLDER = "openmausbot-sentinel";

/** The background services an earlier version installed. A new install replaces them: two would serve one data folder. */
export const FORMER_SYSTEMD_UNIT = "openmausbot";
export const FORMER_LAUNCHD_LABEL = "com.openmausbot.serve";
export const FORMER_SENTINEL_SYSTEMD_UNIT = "openmausbot-sentinel";
export const FORMER_SENTINEL_LAUNCHD_LABEL = "com.openmausbot.sentinel";
/** The Linux login entry an earlier version wrote. */
export const FORMER_AUTOSTART_FILE = "openmausbot.desktop";

/** The command the npm package installed before the rename; scripts that call it keep working. */
export const FORMER_COMMAND_NAME = "openmausbot";
