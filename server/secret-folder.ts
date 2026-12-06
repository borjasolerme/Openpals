// Security: the private folder, inside a bot's own workspace, where a secret the person gave for the
// bot's commands lives for a day. Nothing that syncs, backs up, moves, links, attaches, publishes, uploads or snapshots
// workspace files may carry anything under it.
import { FORMER_SECRET_FOLDER } from "../electron/former-names.mjs";

export const SECRET_FOLDER = ".openpals-secrets";

export const SECRET_FILE_REFUSAL =
  "That file holds a secret the person gave for your own commands only: it cannot be opened from chat, attached, published, uploaded or read by a helper.";

/** Every name the folder has had; a bot's workspace may still hold one from before the rename. */
export const SECRET_FOLDER_NAMES: readonly string[] = [SECRET_FOLDER, FORMER_SECRET_FOLDER];

export function inSecretFolder(path: string): boolean {
  return path.split(/[\\/]/).some((part) => SECRET_FOLDER_NAMES.includes(part));
}
