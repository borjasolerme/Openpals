// A server's secrets can live outside its data folder: in its environment, in a private secrets file
// (OPENPALS_SECRETS_FILE), in systemd credentials ($CREDENTIALS_DIRECTORY) or in Docker secrets (/run/secrets).
// Precedence: environment, then those files, then config.json. A key set outside the app is read-only in Settings.
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

/** Every credential config.json keeps under a fixed name, by the environment variable that overrides it. */
export const SERVER_SECRETS = [
  { section: "openai", field: "key", env: "OMB_OPENAI_API_KEY" },
  { section: "anthropic", field: "key", env: "OMB_ANTHROPIC_API_KEY" },
  { section: "openrouter", field: "key", env: "OMB_OPENROUTER_API_KEY" },
  { section: "mistral", field: "key", env: "MISTRAL_API_KEY" },
  { section: "cerebras", field: "key", env: "CEREBRAS_API_KEY" },
  { section: "groq", field: "key", env: "OMB_GROQ_API_KEY" },
  { section: "greenference", field: "key", env: "OMB_GREENFERENCE_API_KEY" },
  { section: "meta", field: "key", env: "OMB_META_API_KEY" },
  { section: "deepseek", field: "key", env: "OMB_DEEPSEEK_API_KEY" },
  { section: "openaiCompat", field: "key", env: "OPENAI_COMPAT_API_KEY" },
  { section: "xai", field: "key", env: "XAI_API_KEY" },
  { section: "box", field: "token", env: "BOX_TOKEN" },
  { section: "tts", field: "key", env: "OMB_TTS_KEY" },
  { section: "tts", field: "fishKey", env: "OMB_FISH_AUDIO_API_KEY" },
  { section: "decider", field: "key", env: "OMB_JEV_API_KEY" },
  { section: "decider", field: "openrouterKey", env: "OMB_OPENROUTER_DECIDER_KEY" },
  { section: "decider", field: "workersAiToken", env: "OMB_WORKERS_AI_TOKEN" },
  { section: "imageGen", field: "key", env: "OMB_OPENAI_IMAGE_KEY" },
  { section: "imageGen", field: "customApiKey", env: "OMB_CUSTOM_IMAGE_KEY" },
  { section: "live", field: "key", env: "OMB_OPENAI_LIVE_KEY" },
  { section: "treg", field: "key", env: "OMB_TREG_KEY" },
  { section: "postiz", field: "key", env: "OMB_POSTIZ_API_KEY" },
  { section: "opencodeGo", field: "apiKey", env: "OPENCODE_API_KEY" },
  { section: "composio", field: "apiKey", env: "COMPOSIO_API_KEY" },
] as const;

export const SECRETS_FILE_ENV = "OPENPALS_SECRETS_FILE";
export const LOGINS_KEY_ENV = "OPENPALS_LOGINS_KEY";
export const LOGINS_KEY_FILE_ENV = "OPENPALS_LOGINS_KEY_FILE";
export const DOCKER_SECRETS_DIR = "/run/secrets";
/** The one-file form inside $CREDENTIALS_DIRECTORY or /run/secrets: the same NAME=value lines as OPENPALS_SECRETS_FILE. */
const BUNDLE_NAMES = ["openpals-secrets", "openpals_secrets"];
const LOGINS_KEY_SHAPE = /^[0-9a-f]{64}$/;

export class SecretsFileError extends Error {
  override name = "SecretsFileError";
}

export interface ServerSecrets {
  /** Values read from files, by the environment name the server reads; a name the environment already sets is left out. */
  fromFiles: Map<string, string>;
  /** Every secret set outside the app, from the environment or a file. */
  outside: Set<string>;
  /** The saved-logins key from outside the data folder, when one is set. */
  loginsKey?: string;
  /** Where file values came from, with how many: paths and counts only. */
  sources: Array<{ path: string; count: number }>;
  /** Names a secrets file holds that the server does not read. */
  unknown: string[];
}

export interface SecretSourceOptions {
  dataDir: string;
  env?: NodeJS.ProcessEnv;
  dockerDir?: string;
  platform?: NodeJS.Platform;
}

const KNOWN: ReadonlySet<string> = new Set([...SERVER_SECRETS.map((secret) => secret.env), LOGINS_KEY_ENV]);

/** The name the server reads for a name written in a file: the OPENPALS_ spelling of an OMB_ name is accepted too. */
export function secretName(written: string): string | undefined {
  const upper = written.toUpperCase();
  if (KNOWN.has(upper)) return upper;
  const legacy = upper.startsWith("OPENPALS_") ? `OMB_${upper.slice("OPENPALS_".length)}` : "";
  return KNOWN.has(legacy) ? legacy : undefined;
}

/** The real path, through the nearest folder that exists for a path not made yet. */
function realOrResolved(path: string): string {
  const full = resolve(path);
  try { return realpathSync(full); } catch {
    const parent = dirname(full);
    return parent === full ? full : join(realOrResolved(parent), basename(full));
  }
}

export function isInside(path: string, dir: string): boolean {
  const rel = relative(realOrResolved(dir), realOrResolved(path));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** Security: a secrets file other users can read, or one inside the data folder, defeats the point of keeping it apart. */
export function assertPrivateFile(path: string, what: string, options: { dataDir: string; platform?: NodeJS.Platform }): void {
  if (isInside(path, options.dataDir)) {
    throw new SecretsFileError(`${what} ${path} is inside the data folder ${options.dataDir}. Keep it somewhere else, such as /etc/openpals/secrets.env.`);
  }
  let mode: number;
  try {
    const stat = statSync(path);
    if (!stat.isFile()) throw new SecretsFileError(`${what} ${path} is not a file.`);
    mode = stat.mode;
  } catch (error) {
    if (error instanceof SecretsFileError) throw error;
    throw new SecretsFileError(`${what} ${path} can't be read: ${(error as NodeJS.ErrnoException).code ?? "unknown error"}.`);
  }
  if ((options.platform ?? process.platform) !== "win32" && mode & 0o077) {
    throw new SecretsFileError(`${what} ${path} can be opened by other users (mode ${(mode & 0o777).toString(8).padStart(3, "0")}). Run: chmod 600 ${path}`);
  }
}

function unquote(value: string): string {
  const quoted = /^(["'])(.*)\1$/s.exec(value);
  return quoted ? quoted[2]! : value;
}

/** NAME=value lines; blank lines and lines starting with # are skipped. Errors name the line, never its text. */
export function parseSecretsText(text: string, path: string): Array<[name: string, value: string]> {
  const entries: Array<[string, string]> = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(trimmed);
    if (!match) throw new SecretsFileError(`${path} line ${index + 1} is not NAME=value.`);
    entries.push([match[1]!, unquote(match[2]!.trim())]);
  });
  return entries;
}

function readText(path: string, what: string): string {
  try { return readFileSync(path, "utf8"); } catch (error) {
    throw new SecretsFileError(`${what} ${path} can't be read: ${(error as NodeJS.ErrnoException).code ?? "unknown error"}.`);
  }
}

function isFile(path: string): boolean {
  try { return statSync(path).isFile(); } catch { return false; }
}

interface FileValues { path: string; values: Map<string, string> }

function bundleValues(path: string, unknown: Set<string>): FileValues {
  const values = new Map<string, string>();
  for (const [written, value] of parseSecretsText(readText(path, "The secrets file"), path)) {
    const name = secretName(written);
    if (!name) unknown.add(written);
    else if (value) values.set(name, value);
  }
  return { path, values };
}

/** A systemd credentials directory or a Docker secrets directory: one file per secret, named like the variable
 * (any case), or one openpals-secrets file of NAME=value lines. Their runtime mounts them, so their mode is its business. */
function directoryValues(dir: string, unknown: Set<string>): FileValues[] {
  if (!existsSync(dir)) return [];
  const found: FileValues[] = [];
  for (const bundle of BUNDLE_NAMES) {
    const path = join(dir, bundle);
    if (isFile(path)) found.push(bundleValues(path, unknown));
  }
  const single = new Map<string, string>();
  for (const name of KNOWN) {
    const spellings = [name, name.toLowerCase()];
    if (name.startsWith("OMB_")) spellings.push(`OPENPALS_${name.slice(4)}`, `openpals_${name.slice(4).toLowerCase()}`);
    const path = spellings.map((spelling) => join(dir, spelling)).find(isFile);
    const value = path ? readText(path, "The secret").trim() : "";
    if (value) single.set(name, value);
  }
  if (single.size) found.push({ path: dir, values: single });
  return found;
}

function validLoginsKey(value: string, from: string): string {
  const key = value.trim().toLowerCase();
  if (!LOGINS_KEY_SHAPE.test(key)) {
    throw new SecretsFileError(`The saved-logins key from ${from} must be 64 hexadecimal characters. Make one with: openssl rand -hex 32`);
  }
  return key;
}

/** Reads every secret source without changing anything. Throws SecretsFileError for a source the server must not start with.
 * Under the desktop app the environment holds its own encrypted store's keys, so nothing counts as set outside it. */
export function readServerSecrets(options: SecretSourceOptions): ServerSecrets {
  const env = options.env ?? process.env;
  const result: ServerSecrets = { fromFiles: new Map(), outside: new Set(), sources: [], unknown: [] };
  if (env.OMB_DESKTOP_PARENT === "1") return result;
  for (const name of KNOWN) if (env[name]) result.outside.add(name);
  const unknown = new Set<string>();
  const files: FileValues[] = [];
  const explicit = env[SECRETS_FILE_ENV]?.trim();
  if (explicit) {
    if (!existsSync(explicit)) throw new SecretsFileError(`${SECRETS_FILE_ENV} is ${explicit}, which doesn't exist.`);
    const runtimeMounted = [env.CREDENTIALS_DIRECTORY, options.dockerDir ?? DOCKER_SECRETS_DIR].some((dir) => dir && isInside(explicit, dir));
    if (runtimeMounted) {
      if (isInside(explicit, options.dataDir)) throw new SecretsFileError(`The secrets file ${explicit} is inside the data folder ${options.dataDir}.`);
    } else {
      assertPrivateFile(explicit, "The secrets file", options);
    }
    files.push(bundleValues(explicit, unknown));
  }
  if (env.CREDENTIALS_DIRECTORY) files.push(...directoryValues(env.CREDENTIALS_DIRECTORY, unknown));
  files.push(...directoryValues(options.dockerDir ?? DOCKER_SECRETS_DIR, unknown));
  for (const file of files) {
    let count = 0;
    for (const [name, value] of file.values) {
      if (env[name] || result.fromFiles.has(name)) continue;
      result.outside.add(name);
      result.fromFiles.set(name, value);
      count += 1;
    }
    if (count) result.sources.push({ path: file.path, count });
  }
  result.unknown = [...unknown].sort();

  const keyFile = env[LOGINS_KEY_FILE_ENV]?.trim();
  if (env[LOGINS_KEY_ENV]) {
    result.loginsKey = validLoginsKey(env[LOGINS_KEY_ENV], LOGINS_KEY_ENV);
  } else if (keyFile) {
    assertPrivateFile(keyFile, `${LOGINS_KEY_FILE_ENV} file`, options);
    result.loginsKey = validLoginsKey(readText(keyFile, "The saved-logins key file"), keyFile);
  } else if (result.fromFiles.has(LOGINS_KEY_ENV)) {
    result.loginsKey = validLoginsKey(result.fromFiles.get(LOGINS_KEY_ENV)!, "the secrets file");
  }
  result.fromFiles.delete(LOGINS_KEY_ENV);
  result.outside.delete(LOGINS_KEY_ENV);
  return result;
}

let setOutside: ReadonlySet<string> = new Set();

/** Names of the secrets set outside the app for this run (environment names, as SERVER_SECRETS lists them). */
export function secretsSetOutside(): ReadonlySet<string> {
  return setOutside;
}

/** Reads the sources, fills the environment from the files (loadConfig prefers the environment) and takes the logins key
 * out of the environment, so no child process inherits it. */
export function loadServerSecrets(options: SecretSourceOptions & { log?: (line: string) => void }): ServerSecrets {
  const env = options.env ?? process.env;
  const secrets = readServerSecrets(options);
  for (const [name, value] of secrets.fromFiles) env[name] = value;
  delete env[LOGINS_KEY_ENV];
  setOutside = new Set(secrets.outside);
  const log = options.log ?? ((line: string) => console.log(line));
  for (const source of secrets.sources) log(`secrets: ${source.count} from ${source.path}`);
  if (secrets.unknown.length) log(`secrets: ignored names the server doesn't read: ${secrets.unknown.join(", ")}`);
  return secrets;
}

/** For the server's startup: a source it must not use stops it with the reason. */
export function loadServerSecretsOrExit(dataDir: string): ServerSecrets {
  try {
    return loadServerSecrets({ dataDir });
  } catch (error) {
    if (!(error instanceof SecretsFileError)) throw error;
    console.error(`secrets: ${error.message}`);
    process.exit(1);
  }
}

type Patch = Record<string, unknown>;

function sectionOf(patch: Patch, section: string): Record<string, unknown> | undefined {
  const value = patch[section];
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

/** Secrets set outside the app that a config patch would set to a value. */
export function outsideSecretsSetBy(patch: Patch, outside: ReadonlySet<string> = setOutside): string[] {
  return SERVER_SECRETS.filter(({ section, field, env }) => {
    const value = sectionOf(patch, section)?.[field];
    return outside.has(env) && typeof value === "string" && value.trim() !== "";
  }).map(({ env }) => env);
}

/** Security: a secret set outside the app is never written to config.json, not even as an empty value. */
export function withoutOutsideSecrets<T extends object>(patch: T, outside: ReadonlySet<string> = setOutside): T {
  const touched = SERVER_SECRETS.filter(({ section, field, env }) => outside.has(env) && sectionOf(patch as Patch, section)?.[field] !== undefined);
  if (!touched.length) return patch;
  const next = structuredClone(patch) as Patch;
  for (const { section, field } of touched) delete sectionOf(next, section)![field];
  return next as T;
}

export function outsideSecretRefusal(names: readonly string[]): string {
  return `${names.join(", ")} ${names.length > 1 ? "are" : "is"} set outside the app, in the server's environment or secrets file. Change it there and restart the server.`;
}
