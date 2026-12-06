import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { adoptFormerEnv } from "../electron/former-names.mjs";
import { DATA_DIR, loadConfig, saveConfig, syncCredentialEnv, WORKSPACE_CREDENTIAL_ENV } from "./config.ts";
import {
  loadServerSecrets, outsideSecretRefusal, outsideSecretsSetBy, parseSecretsText, readServerSecrets, SecretsFileError, SERVER_SECRETS, withoutOutsideSecrets,
} from "./server-secrets.ts";

// Obvious fakes only.
const FILE_KEY = "sk-proj-fixture-from-file";
const ENV_KEY = "sk-proj-fixture-from-env";
const CONFIG_KEY = "sk-proj-fixture-from-config";
const LOGINS_KEY = "cd".repeat(32);
const posix = process.platform !== "win32";

let dir: string;
let dataDir: string;
let dockerDir: string;
const touchedEnv = new Set<string>();
const savedEnv = new Map<string, string | undefined>();

function setEnv(name: string, value: string | undefined) {
  if (!savedEnv.has(name)) savedEnv.set(name, process.env[name]);
  touchedEnv.add(name);
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function privateFile(path: string, text: string): string {
  writeFileSync(path, text, { mode: 0o600 });
  if (posix) chmodSync(path, 0o600);
  return path;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "openpals-secrets-"));
  dataDir = join(dir, "data");
  dockerDir = join(dir, "run-secrets");
  mkdirSync(dataDir);
  for (const { env } of SERVER_SECRETS) setEnv(env, undefined);
  for (const name of ["OPENPALS_SECRETS_FILE", "OPENPALS_LOGINS_KEY", "OPENPALS_LOGINS_KEY_FILE", "CREDENTIALS_DIRECTORY", "OPENPALS_DESKTOP_PARENT"]) setEnv(name, undefined);
});

afterEach(() => {
  loadServerSecrets({ dataDir, env: {}, dockerDir, log: () => {} });
  for (const name of touchedEnv) {
    const value = savedEnv.get(name);
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  touchedEnv.clear();
  savedEnv.clear();
  rmSync(join(DATA_DIR, "config.json"), { force: true });
  rmSync(dir, { recursive: true, force: true });
});

describe("the secrets a server can keep outside", () => {
  it("are every key the desktop keeps in its encrypted store, plus Composio's, and none reaches an engine", () => {
    const desktop = readFileSync(new URL("../electron/workspace-credentials.mjs", import.meta.url), "utf8");
    const stored = [...desktop.matchAll(/section: "(\w+)", field: "(\w+)", name: "\w+", env: "(\w+)"/g)].map(([, section, field, env]) => ({ section, field, env }));
    expect(stored.length).toBeGreaterThan(20);
    expect([...SERVER_SECRETS].sort((a, b) => a.env.localeCompare(b.env)))
      .toEqual([...stored, { section: "composio", field: "apiKey", env: "COMPOSIO_API_KEY" }].sort((a, b) => a.env.localeCompare(b.env)));
    for (const { env } of SERVER_SECRETS) expect(WORKSPACE_CREDENTIAL_ENV, env).toContain(env);
  });
});

describe("reading a secrets file", () => {
  it("takes NAME=value lines, comments, export and quotes, and names a bad line without its text", () => {
    expect(parseSecretsText("# keys\n\nexport OPENPALS_OPENAI_API_KEY=\"sk-a\"\r\nCOMPOSIO_API_KEY = 'ak_b'\nOPENPALS_TTS_KEY=sk_c\n", "/f")).toEqual([
      ["OPENPALS_OPENAI_API_KEY", "sk-a"], ["COMPOSIO_API_KEY", "ak_b"], ["OPENPALS_TTS_KEY", "sk_c"],
    ]);
    expect(() => parseSecretsText("OPENPALS_OPENAI_API_KEY=ok\nsk-proj-pasted-alone\n", "/f")).toThrow("/f line 2 is not NAME=value.");
    try { parseSecretsText("sk-proj-pasted-alone", "/f"); } catch (error) { expect(String(error)).not.toContain("sk-proj"); }
  });
});

describe("where a server's secrets come from", () => {
  it("prefers the environment, then the secrets file, then config.json", () => {
    const file = privateFile(join(dir, "secrets.env"), `OPENPALS_OPENAI_API_KEY=${FILE_KEY}\nCOMPOSIO_API_KEY=ak_fixture_file\nOPENPALS_TTS_KEY=sk_fixture_tts\nNOT_OURS=1\n`);
    saveConfig({ openai: { key: CONFIG_KEY }, composio: { apiKey: "ak_fixture_config" }, mistral: { key: "fixture-mistral-config" } });
    setEnv("OPENPALS_SECRETS_FILE", file);
    setEnv("COMPOSIO_API_KEY", "ak_fixture_env");
    for (const name of ["OPENPALS_TTS_KEY"]) setEnv(name, undefined);
    const lines: string[] = [];
    const secrets = loadServerSecrets({ dataDir: DATA_DIR, dockerDir, log: (line) => lines.push(line) });

    expect([...secrets.outside].sort()).toEqual(["COMPOSIO_API_KEY", "OPENPALS_OPENAI_API_KEY", "OPENPALS_TTS_KEY"]);
    expect(lines).toEqual([`secrets: 2 from ${file}`, "secrets: ignored names the server doesn't read: NOT_OURS"]);
    expect(lines.join("\n")).not.toContain("fixture");
    const cfg = loadConfig();
    expect(cfg.composio?.apiKey).toBe("ak_fixture_env");
    expect(cfg.openai?.key).toBe(FILE_KEY);
    expect(cfg.tts?.key).toBe("sk_fixture_tts");
    expect(cfg.mistral?.key).toBe("fixture-mistral-config");

    setEnv("OPENPALS_OPENAI_API_KEY", ENV_KEY);
    expect(readServerSecrets({ dataDir: DATA_DIR, dockerDir }).fromFiles.has("OPENPALS_OPENAI_API_KEY")).toBe(false);
  });

  it("keeps an old install working: no sources, keys from config.json, saved there as before", () => {
    const secrets = loadServerSecrets({ dataDir: DATA_DIR, dockerDir, log: () => {} });
    expect(secrets.outside.size).toBe(0);
    expect(secrets.loginsKey).toBeUndefined();
    saveConfig({ openai: { key: CONFIG_KEY }, tts: { key: "sk_fixture_tts" } });
    expect(loadConfig()).toMatchObject({ openai: { key: CONFIG_KEY }, tts: { key: "sk_fixture_tts" } });
    expect(JSON.parse(readFileSync(join(DATA_DIR, "config.json"), "utf8"))).toMatchObject({ openai: { key: CONFIG_KEY } });
  });

  it.skipIf(!posix)("refuses a secrets file other users can open, and one inside the data folder", () => {
    const file = join(dir, "secrets.env");
    writeFileSync(file, `OPENPALS_OPENAI_API_KEY=${FILE_KEY}\n`);
    chmodSync(file, 0o640);
    expect(() => readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_SECRETS_FILE: file } }))
      .toThrow(new SecretsFileError(`The secrets file ${file} can be opened by other users (mode 640). Run: chmod 600 ${file}`));
    chmodSync(file, 0o604);
    expect(() => readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_SECRETS_FILE: file } })).toThrow("chmod 600");

    const inside = privateFile(join(dataDir, "secrets.env"), `OPENPALS_OPENAI_API_KEY=${FILE_KEY}\n`);
    expect(() => readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_SECRETS_FILE: inside } })).toThrow("is inside the data folder");
    expect(() => readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_SECRETS_FILE: join(dir, "missing.env") } })).toThrow("doesn't exist");
  });

  it("finds systemd credentials and Docker secrets, one file per key or one openpals-secrets file", () => {
    const credentials = join(dir, "credentials");
    mkdirSync(credentials);
    mkdirSync(dockerDir);
    writeFileSync(join(credentials, "COMPOSIO_API_KEY"), "ak_fixture_systemd\n");
    writeFileSync(join(dockerDir, "composio_api_key"), "ak_fixture_docker\n");
    writeFileSync(join(dockerDir, "openpals_openai_api_key"), `${FILE_KEY}\n`, { mode: 0o644 });
    writeFileSync(join(dockerDir, "openpals_secrets"), "XAI_API_KEY=xai-fixture\nOPENPALS_OPENAI_API_KEY=sk-proj-fixture-bundle\n", { mode: 0o444 });
    writeFileSync(join(dockerDir, "openpals_logins_key"), `${LOGINS_KEY}\n`);

    const secrets = readServerSecrets({ dataDir, dockerDir, env: { CREDENTIALS_DIRECTORY: credentials } });
    expect(Object.fromEntries(secrets.fromFiles)).toEqual({
      COMPOSIO_API_KEY: "ak_fixture_systemd",
      XAI_API_KEY: "xai-fixture",
      OPENPALS_OPENAI_API_KEY: "sk-proj-fixture-bundle",
    });
    expect(secrets.loginsKey).toBe(LOGINS_KEY);
    expect(secrets.outside.has("OPENPALS_LOGINS_KEY")).toBe(false);
    expect(secrets.sources.map((source) => source.path)).toEqual([credentials, join(dockerDir, "openpals_secrets"), dockerDir]);

    expect(readServerSecrets({ dataDir, dockerDir: join(dir, "absent"), env: {} }).outside.size).toBe(0);
  });

  it("treats nothing as set outside under the desktop app, whose environment is its own encrypted store", () => {
    const file = privateFile(join(dir, "secrets.env"), `OPENPALS_OPENAI_API_KEY=${FILE_KEY}\n`);
    const secrets = readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_DESKTOP_PARENT: "1", OPENPALS_OPENAI_API_KEY: ENV_KEY, OPENPALS_SECRETS_FILE: file } });
    expect(secrets.outside.size).toBe(0);
    expect(secrets.fromFiles.size).toBe(0);
  });
});

describe("the saved-logins key", () => {
  it("comes from OPENPALS_LOGINS_KEY, then OPENPALS_LOGINS_KEY_FILE, then the secrets file, and leaves the environment", () => {
    const keyFile = privateFile(join(dir, "logins.key"), `${"ef".repeat(32)}\n`);
    const file = privateFile(join(dir, "secrets.env"), `OPENPALS_LOGINS_KEY=${"12".repeat(32)}\n`);
    const env: NodeJS.ProcessEnv = { OPENPALS_LOGINS_KEY: LOGINS_KEY.toUpperCase(), OPENPALS_LOGINS_KEY_FILE: keyFile, OPENPALS_SECRETS_FILE: file };
    expect(readServerSecrets({ dataDir, dockerDir, env }).loginsKey).toBe(LOGINS_KEY);
    expect(readServerSecrets({ dataDir, dockerDir, env: { ...env, OPENPALS_LOGINS_KEY: undefined } }).loginsKey).toBe("ef".repeat(32));
    expect(readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_SECRETS_FILE: file } }).loginsKey).toBe("12".repeat(32));

    loadServerSecrets({ dataDir, dockerDir, env, log: () => {} });
    expect(env.OPENPALS_LOGINS_KEY).toBeUndefined();
  });

  it("is still read after the entry point moves settings written under a former prefix", () => {
    const keyFile = privateFile(join(dir, "logins.key"), `${"ef".repeat(32)}\n`);
    const file = privateFile(join(dir, "secrets.env"), `OPENPALS_OPENAI_API_KEY=${FILE_KEY}\n`);
    const env = adoptFormerEnv<NodeJS.ProcessEnv>({ OPENPALS_LOGINS_KEY_FILE: keyFile, OPENPALS_SECRETS_FILE: file, OPENPALS_ANTHROPIC_API_KEY: ENV_KEY });
    const secrets = readServerSecrets({ dataDir, dockerDir, env });
    expect(secrets.loginsKey).toBe("ef".repeat(32));
    expect(secrets.fromFiles.get("OPENPALS_OPENAI_API_KEY")).toBe(FILE_KEY);
    expect(secrets.outside.has("OPENPALS_ANTHROPIC_API_KEY")).toBe(true);
    expect(adoptFormerEnv<NodeJS.ProcessEnv>({ OPENPALS_LOGINS_KEY: LOGINS_KEY }).OPENPALS_LOGINS_KEY).toBe(LOGINS_KEY);
  });

  it("refuses a key of the wrong shape and a key file other users can open", () => {
    expect(() => readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_LOGINS_KEY: "hunter2" } })).toThrow("openssl rand -hex 32");
    const keyFile = join(dir, "logins.key");
    writeFileSync(keyFile, LOGINS_KEY);
    if (posix) {
      chmodSync(keyFile, 0o644);
      expect(() => readServerSecrets({ dataDir, dockerDir, env: { OPENPALS_LOGINS_KEY_FILE: keyFile } })).toThrow("chmod 600");
    }
  });
});

describe("Settings and a key set outside the app", () => {
  it("is refused as a change, dropped from a clear, and never written to config.json", () => {
    const file = privateFile(join(dir, "secrets.env"), `OPENPALS_OPENAI_API_KEY=${FILE_KEY}\nOPENPALS_TTS_KEY=sk_fixture_tts\n`);
    setEnv("OPENPALS_SECRETS_FILE", file);
    loadServerSecrets({ dataDir: DATA_DIR, dockerDir, log: () => {} });

    expect(outsideSecretsSetBy({ openai: { key: "sk-proj-typed" }, tts: { key: "", voice: "v" }, mistral: { key: "m" } })).toEqual(["OPENPALS_OPENAI_API_KEY"]);
    expect(outsideSecretRefusal(["OPENPALS_OPENAI_API_KEY"])).toBe("OPENPALS_OPENAI_API_KEY is set outside the app, in the server's environment or secrets file. Change it there and restart the server.");
    const patch = { openai: { key: "" }, tts: { key: "sk_typed", voice: "v" } };
    expect(withoutOutsideSecrets(patch)).toEqual({ openai: {}, tts: { voice: "v" } });
    expect(patch.tts.key).toBe("sk_typed");

    saveConfig({ openai: { key: "sk-proj-typed" }, tts: { key: "", voice: "v" }, mistral: { key: "fixture-mistral" } });
    const disk = readFileSync(join(DATA_DIR, "config.json"), "utf8");
    expect(disk).not.toContain("sk-proj-typed");
    expect(JSON.parse(disk)).toEqual({ openai: {}, tts: { voice: "v" }, mistral: { key: "fixture-mistral" } });

    syncCredentialEnv({ openai: { key: "" }, tts: { key: "sk_typed" } });
    expect(process.env.OPENPALS_OPENAI_API_KEY).toBe(FILE_KEY);
    expect(process.env.OPENPALS_TTS_KEY).toBe("sk_fixture_tts");
    expect(loadConfig().openai?.key).toBe(FILE_KEY);
  });
});
