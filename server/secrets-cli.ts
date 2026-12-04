import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { acquireDataDirLease, DataDirLeaseError } from "./data-dir-lease.ts";
import { LOGINS_KEY_FILE, readDataDirLoginsKey, rekeyLogins, type RekeyResult } from "./login-store.ts";
import {
  assertPrivateFile, isInside, LOGINS_KEY_ENV, parseSecretsText, readServerSecrets, secretName, SECRETS_FILE_ENV, SERVER_SECRETS,
} from "./server-secrets.ts";

export const SECRETS_USAGE = `openmausbot secrets move --secrets-file PATH [--data-dir DIR] [--dry-run] [--json]
openmausbot secrets rekey-logins [--secrets-file PATH] [--data-dir DIR] [--dry-run] [--json]

move          moves the keys saved in config.json, and the saved-logins key, into
              a secrets file outside the data dir (created 0600), then removes
              them from the data dir. Stop the server first; start it again with
              OPENPALS_SECRETS_FILE set to that file.
rekey-logins  seals the saved logins with the key set outside the data dir
              (OPENPALS_LOGINS_KEY, OPENPALS_LOGINS_KEY_FILE or the secrets file)
              and deletes the data dir's own key. Stop the server first.

--secrets-file  the secrets file (default: $OPENPALS_SECRETS_FILE)
--dry-run       print what would change and change nothing`;

export interface SecretsArgs {
  action: "move" | "rekey-logins" | "help";
  dataDir: string;
  secretsFile?: string;
  dryRun: boolean;
  json: boolean;
}

export function parseSecretsArgs(argv: string[], env: NodeJS.ProcessEnv = process.env): SecretsArgs | { error: string; json: boolean } {
  const json = argv.includes("--json");
  const [action, ...rest] = argv;
  if (!action || action === "help" || action === "--help" || action === "-h") return { action: "help", dataDir: "", dryRun: false, json };
  if (action !== "move" && action !== "rekey-logins") return { error: `unknown secrets command "${action}"; use move or rekey-logins`, json };
  const args: SecretsArgs = { action, dataDir: env.OMB_DATA_DIR || join(homedir(), ".openmausbot"), dryRun: false, json };
  const fromEnv = env[SECRETS_FILE_ENV]?.trim();
  if (fromEnv) args.secretsFile = resolve(fromEnv);
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]!;
    const value = rest[i + 1];
    if (arg === "--json") continue;
    if (arg === "--dry-run") args.dryRun = true;
    else if ((arg === "--data-dir" || arg === "--secrets-file") && value && !value.startsWith("--")) {
      if (arg === "--data-dir") args.dataDir = resolve(value);
      else args.secretsFile = resolve(value);
      i += 1;
    } else if (arg === "--data-dir" || arg === "--secrets-file") return { error: `${arg} needs a value`, json };
    else return { error: `unknown argument "${arg}"`, json };
  }
  return args;
}

export interface MoveResult {
  ok: true;
  dryRun: boolean;
  secretsFile: string;
  /** Written to the secrets file and removed from config.json. */
  moved: string[];
  /** Already in the secrets file with the same value: removed from config.json. */
  alreadyThere: string[];
  /** The secrets file holds a different value: left in config.json, where the secrets file's value already wins. */
  conflicts: string[];
  loginsKey: "moved" | "already" | "conflict" | "none";
}

class CliError extends Error {
  override name = "CliError";
}

function readConfig(path: string): Record<string, unknown> | null {
  let text: string;
  try { text = readFileSync(path, "utf8"); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new CliError(`${path} can't be read: ${(error as NodeJS.ErrnoException).code ?? "unknown error"}`);
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new CliError(`${path} is not valid JSON; fix it before moving its keys.`); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new CliError(`${path} is not a JSON object.`);
  return parsed as Record<string, unknown>;
}

function section(config: Record<string, unknown> | null, name: string): Record<string, unknown> | undefined {
  const value = config?.[name];
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function withLease<T>(dataDir: string, run: () => T): T {
  let lease: { release(): boolean };
  try { lease = acquireDataDirLease(dataDir); } catch (error) {
    if (error instanceof DataDirLeaseError) throw new CliError(`Openpals is using ${dataDir}. Stop the server, then run this again. (${error.message})`);
    throw error;
  }
  try { return run(); } finally { lease.release(); }
}

/** Writes the secrets file before config.json changes, so a failed write never loses a key. */
export function moveSecrets(args: { dataDir: string; secretsFile: string; dryRun: boolean }): MoveResult {
  const { dataDir, secretsFile, dryRun } = args;
  if (isInside(secretsFile, dataDir)) throw new CliError(`${secretsFile} is inside the data dir ${dataDir}; pick a path outside it, such as /etc/openpals/secrets.env.`);
  const existing = existsSync(secretsFile) ? (assertPrivateFile(secretsFile, "The secrets file", { dataDir }), readFileSync(secretsFile, "utf8")) : "";
  const inFile = new Map<string, string>();
  for (const [written, value] of parseSecretsText(existing, secretsFile)) {
    const name = secretName(written);
    if (name && value) inFile.set(name, value);
  }
  const configPath = join(dataDir, "config.json");
  const config = readConfig(configPath);
  const result: MoveResult = { ok: true, dryRun, secretsFile, moved: [], alreadyThere: [], conflicts: [], loginsKey: "none" };
  const additions: string[] = [];
  const removals: Array<{ section: string; field: string }> = [];
  for (const { section: name, field, env } of SERVER_SECRETS) {
    const raw = section(config, name)?.[field];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) continue;
    const current = inFile.get(env);
    if (current === undefined) {
      result.moved.push(env);
      additions.push(`${env}=${value}`);
      removals.push({ section: name, field });
    } else if (current === value) {
      result.alreadyThere.push(env);
      removals.push({ section: name, field });
    } else {
      result.conflicts.push(env);
    }
  }
  const loginsKey = readDataDirLoginsKey(dataDir);
  if (loginsKey) {
    const current = inFile.get(LOGINS_KEY_ENV)?.trim().toLowerCase();
    result.loginsKey = current === undefined ? "moved" : current === loginsKey ? "already" : "conflict";
    if (result.loginsKey === "moved") additions.push(`${LOGINS_KEY_ENV}=${loginsKey}`);
  }
  if (dryRun || (!removals.length && !additions.length && result.loginsKey !== "already")) return result;
  return withLease(dataDir, () => {
    if (additions.length) {
      mkdirSync(dirname(secretsFile), { recursive: true, mode: 0o700 });
      const head = existing && !existing.endsWith("\n") ? `${existing}\n` : existing;
      writeFileAtomic(secretsFile, `${head}${additions.join("\n")}\n`, { mode: 0o600 });
    }
    if (config && removals.length) {
      for (const { section: name, field } of removals) delete section(config, name)![field];
      writeFileAtomic(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
    }
    if (result.loginsKey === "moved" || result.loginsKey === "already") rmSync(join(dataDir, LOGINS_KEY_FILE), { force: true });
    return result;
  });
}

export function rekeySavedLogins(args: { dataDir: string; secretsFile?: string; dryRun: boolean }, env: NodeJS.ProcessEnv = process.env): RekeyResult & { ok: true; dryRun: boolean } {
  const secrets = readServerSecrets({ dataDir: args.dataDir, env: { ...env, ...(args.secretsFile ? { [SECRETS_FILE_ENV]: args.secretsFile } : {}) } });
  if (!secrets.loginsKey) {
    throw new CliError("No saved-logins key is set outside the data dir. Set OPENPALS_LOGINS_KEY_FILE, or put OPENPALS_LOGINS_KEY in the secrets file (make one with: openssl rand -hex 32), then run this again.");
  }
  const key = secrets.loginsKey;
  const rekey = () => ({ ok: true as const, dryRun: args.dryRun, ...rekeyLogins(args.dataDir, key, { dryRun: args.dryRun }) });
  return args.dryRun ? rekey() : withLease(args.dataDir, rekey);
}

function moveLines(result: MoveResult): string[] {
  const would = result.dryRun ? "Would move" : "Moved";
  const lines = [
    result.moved.length ? `${would} to ${result.secretsFile}: ${result.moved.join(", ")}` : "No keys to move from config.json.",
    ...result.alreadyThere.length ? [`Already in the secrets file, ${result.dryRun ? "would be " : ""}removed from config.json: ${result.alreadyThere.join(", ")}`] : [],
    ...result.conflicts.length ? [`Left in config.json, the secrets file holds a different value: ${result.conflicts.join(", ")}`] : [],
    ...result.loginsKey === "moved" ? [`${would} the saved-logins key to ${result.secretsFile}.`]
      : result.loginsKey === "conflict" ? ["Left the saved-logins key in the data dir: the secrets file holds a different one. Run secrets rekey-logins to switch."] : [],
  ];
  if (result.dryRun) lines.push("Dry run: nothing was changed.");
  else lines.push(`Next: start the server with ${SECRETS_FILE_ENV}=${result.secretsFile}`);
  return lines;
}

function rekeyLines(result: RekeyResult & { dryRun: boolean }): string[] {
  const lines = [
    result.logins === "rekeyed" ? `${result.dryRun ? "Would seal" : "Sealed"} the saved logins with the key set outside the data dir.`
      : result.logins === "already" ? "The saved logins already use the key set outside the data dir."
        : "There are no saved logins.",
  ];
  if (result.removedDataDirKey) lines.push(`${result.dryRun ? "Would delete" : "Deleted"} the data dir's own logins key.`);
  if (result.dryRun) lines.push("Dry run: nothing was changed.");
  return lines;
}

export interface SecretsCliIo {
  log(line: string): void;
  error(line: string): void;
}

export function runSecretsCli(argv: string[], io: SecretsCliIo = { log: (line) => console.log(line), error: (line) => console.error(line) }, env: NodeJS.ProcessEnv = process.env): number {
  const args = parseSecretsArgs(argv, env);
  const fail = (error: string, json: boolean, code: number) => {
    if (json) io.log(JSON.stringify({ ok: false, error }));
    else io.error(error);
    return code;
  };
  if ("error" in args) return fail(`${args.error}\n\n${SECRETS_USAGE}`, args.json, 2);
  if (args.action === "help") {
    io.log(SECRETS_USAGE);
    return 0;
  }
  try {
    if (args.action === "move") {
      if (!args.secretsFile) return fail(`Name the secrets file: --secrets-file /etc/openpals/secrets.env (or set ${SECRETS_FILE_ENV}).`, args.json, 2);
      const result = moveSecrets({ dataDir: args.dataDir, secretsFile: args.secretsFile, dryRun: args.dryRun });
      for (const line of args.json ? [JSON.stringify(result)] : moveLines(result)) io.log(line);
      return 0;
    }
    const result = rekeySavedLogins(args, env);
    for (const line of args.json ? [JSON.stringify(result)] : rekeyLines(result)) io.log(line);
    return 0;
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error), args.json, 1);
  }
}
