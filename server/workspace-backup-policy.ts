import { lstatSync, readlinkSync, type Stats } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parseStoredConfig } from "./config.ts";
import { inSecretFolder } from "./secret-folder.ts";

// Connection sections stay on the destination whole: a restored URL must never redirect an API key kept from that device.
const PORTABLE_CONFIG_KEYS = [
  "profile", "language", "budgets", "billing", "rooms", "threads",
  "features", "browserProfiles",
] as const;

export function portableWorkspaceConfig(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid workspace configuration in backup.");
  const config = parseStoredConfig(value as Parameters<typeof parseStoredConfig>[0]);
  return Object.fromEntries(PORTABLE_CONFIG_KEYS.filter((key) => config[key] !== undefined).map((key) => [key, config[key]]));
}

export function restoredWorkspaceConfig(portable: unknown, destination: unknown): Record<string, unknown> {
  if (!destination || typeof destination !== "object" || Array.isArray(destination)) throw new Error("Invalid destination workspace configuration; connections were not changed.");
  const merged = { ...destination } as Record<string, unknown>;
  for (const key of PORTABLE_CONFIG_KEYS) delete merged[key];
  return { ...merged, ...portableWorkspaceConfig(portable) };
}

export function excludedWorkspaceAuthPath(path: string): boolean {
  if (inSecretFolder(path)) return true;
  if (/^command-allowlist\.json(?:$|\.\d+\.[0-9a-f-]+\.tmp$)/.test(path)) return true;
  if (/^mcp-oauth\.json(?:$|\.\d+\.[0-9a-f-]+\.tmp$)/.test(path)) return true;
  // Saved website logins and their key never leave the computer they were saved on, nor does the key sealing webhook secrets.
  if (/^(?:logins\.json\.enc|logins-key|webhook-key)(?:$|\.\d+\.[0-9a-f-]+\.tmp$)/.test(path)) return true;
  // The HighLevel connection and its key stay with the installation that connected: its refresh token rotates, so a copy signs one side out.
  if (/^(?:highlevel\.json\.enc|highlevel-key)(?:$|\.\d+\.[0-9a-f-]+\.tmp$)/.test(path)) return true;
  return /^(?:(?:providers|caddy|chrome-profile|\.agent-browser)(?:\/|$)|workspace-credentials\.json$|external-runtimes\.json$|browser-engine-key$)/.test(path) ||
    /^(?:config\.json|webhooks\.json|workspace-credentials\.json|external-runtimes\.json|browser-engine-key|sessions\.json|tunnel-account\.json)\.\d+(?:\.[0-9a-f-]+)?\.tmp$/.test(path) ||
    // Website sign-ins a removed desktop left in its folders on this computer.
    /^(?:vm-home|vm-homes\/[^/]+)\/\.browser-profiles(?:\/|$)/.test(path);
}

export function ephemeralWorkspaceTokenPath(path: string): boolean {
  return /^(?:hook-tokens(?:\/|$)|sessions\.json\.open$)/.test(path);
}

/** Not a consistent snapshot while the engine holds it open (unflushed WAL), and reloadable from its sources. */
export function liveDataEnginePath(path: string): boolean {
  return /^bots\/[^/]+\/(?:data\.duckdb(?:\.wal)?$|data-tmp(?:\/|$))/.test(path);
}

/** Read the link text, never follow it. A link points at the bot's own skill, or at the same-named skill brought in
 * from this computer (imported-skills.ts), which the backup carries. */
export function managedTaskSkillLink(source: string, path: string, roots: string[]): boolean {
  const match = /^task-workspaces\/([^/]+)\/[^/]+\/\.(?:claude|agents|grok)\/skills\/([^/]+)$/.exec(path);
  if (!match) return false;
  let target: string;
  try { target = resolve(dirname(source), readlinkSync(source).replace(/^\\\\\?\\/, "")); } catch { return false; }
  return roots.some((root) => {
    const rel = relative(join(root, "workspaces", match[1], "skills"), target);
    return (rel !== "" && !rel.startsWith("..") && !isAbsolute(rel)) || relative(join(root, "imported-skills", match[2]), target) === "";
  });
}

/** A folder a project installs and can install again, never carried: node_modules, and a Python virtual environment (any
 * folder holding pyvenv.cfg, as `python -m venv`, virtualenv, uv and Poetry make them), whose bin/python links to the
 * Python it was made with, outside the workspace. Either may itself be a link. */
export function installedDependencyFolder(source: string, name: string, stat: Stats): boolean {
  if (!stat.isDirectory() && !stat.isSymbolicLink()) return false;
  if (name === "node_modules") return true;
  try { return lstatSync(join(source, "pyvenv.cfg")).isFile(); } catch { return false; }
}

/** A Chromium browser's own profile folder (it holds "Local State"), as a bot's project may keep one: its sign-ins and
 * cookies stay on the computer they were made on, as the app's own browser profiles do, and its caches are large. */
export function browserProfileFolder(source: string, stat: Stats): boolean {
  if (!stat.isDirectory()) return false;
  try { return lstatSync(join(source, "Local State")).isFile(); } catch { return false; }
}

/** Up to three of `paths`, for a note that names what was left out. */
export const examplePaths = (paths: readonly string[]): string => `${paths.slice(0, 3).join(", ")}${paths.length > 3 ? ", …" : ""}`;

/** Python's bytecode cache, written again the next time the code runs. */
export const bytecodeCache = (name: string, stat: Stats): boolean => name === "__pycache__" && (stat.isDirectory() || stat.isSymbolicLink());
