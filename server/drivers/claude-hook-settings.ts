import { createHash } from "node:crypto";
import { join } from "node:path";

import { DATA_DIR } from "../config.ts";

/** In a folder of its own, which the bot box puts back read-only: a bind of the file alone would keep showing the box the
 * copy it was started with after a turn renames a new token over it. */
export function hookTokenFile(threadId: string, botId?: string): string {
  const digest = createHash("sha256").update(`${botId ?? ""}\0${threadId}`).digest("hex").slice(0, 24);
  return join(DATA_DIR, "hook-tokens", digest, "token");
}

/** Hooks for the private --settings file. Claude Code runs each command with the event JSON on
 * stdin and applies any hookSpecificOutput it prints. */
export function claudeHookSettings(helperPath: string, platform: NodeJS.Platform = process.platform): Record<string, unknown> {
  // Claude Code runs `command` as a shell line: sh on macOS and Linux; on Windows Git Bash, or PowerShell
  // when Git Bash is missing, and the two quote differently. Given `args` (2.1.139), it starts `command` itself.
  // JSON quoting is not shell quoting: $(), backticks and $names expand inside double quotes.
  const hook = platform === "win32"
    ? { type: "command", command: process.execPath, args: [helperPath], timeout: 5 }
    : { type: "command", command: [process.execPath, helperPath].map(path => `'${path.replace(/'/g, "'\\''")}'`).join(" "), timeout: 5 };
  const entry = [{ matcher: "", hooks: [hook] }];
  return { PostToolUse: entry, PostToolUseFailure: entry, PreCompact: entry, SessionStart: entry, Stop: entry };
}
