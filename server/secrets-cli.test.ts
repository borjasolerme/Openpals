import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { acquireDataDirLease } from "./data-dir-lease.ts";
import { LOGINS_FILE, LOGINS_KEY_FILE, LoginStore, readDataDirLoginsKey } from "./login-store.ts";
import { runSecretsCli } from "./secrets-cli.ts";
import { readServerSecrets } from "./server-secrets.ts";

// Obvious fakes only.
const posix = process.platform !== "win32";
let dir: string;
let dataDir: string;
let secretsFile: string;

function cli(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = runSecretsCli([...argv, "--data-dir", dataDir], { log: (line) => out.push(line), error: (line) => err.push(line) }, {});
  return { code, out, err, json: () => JSON.parse(out.at(-1)!) };
}

const config = () => JSON.parse(readFileSync(join(dataDir, "config.json"), "utf8"));
const snapshot = () => Object.fromEntries(readdirSync(dataDir).map((name) => [name, readFileSync(join(dataDir, name)).toString("base64")]));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "openpals-secrets-cli-"));
  dataDir = join(dir, "data");
  secretsFile = join(dir, "etc", "openpals", "secrets.env");
  mkdirSync(dataDir);
  writeFileSync(join(dataDir, "config.json"), JSON.stringify({
    openai: { key: "sk-proj-fixture-openai" },
    composio: { apiKey: "ak_fixture", userId: "fixture-user" },
    tts: { key: "sk_fixture_tts", voice: "fixture-voice" },
    mistral: { key: "" },
    xai: { key: "xai-fixture-config", url: "https://xai.example.test" },
    features: { browser: true },
  }, null, 2), { mode: 0o600 });
  new LoginStore({ dataDir }).create({ site: "example.com", hosts: ["example.com"], exactHost: false, username: "alice", password: "fake-password", source: "settings", bots: "all" });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("openpals secrets move", () => {
  it("a dry run lists what would move and changes nothing", () => {
    const before = snapshot();
    const run = cli("move", "--secrets-file", secretsFile, "--dry-run", "--json");
    expect(run.code).toBe(0);
    expect(run.json()).toEqual({
      ok: true, dryRun: true, secretsFile, moved: ["OPENPALS_OPENAI_API_KEY", "XAI_API_KEY", "OPENPALS_TTS_KEY", "COMPOSIO_API_KEY"],
      alreadyThere: [], conflicts: [], loginsKey: "moved",
    });
    expect(run.out.join("\n")).not.toContain("fixture");
    expect(snapshot()).toEqual(before);
    expect(existsSync(secretsFile)).toBe(false);
  });

  it("moves the keys and the logins key into a 0600 file, then the server reads them and the logins still open", () => {
    const legacy = readDataDirLoginsKey(dataDir)!;
    const run = cli("move", "--secrets-file", secretsFile);
    expect(run.code).toBe(0);
    expect(run.out[0]).toBe(`Moved to ${secretsFile}: OPENPALS_OPENAI_API_KEY, XAI_API_KEY, OPENPALS_TTS_KEY, COMPOSIO_API_KEY`);
    expect(run.out.at(-1)).toBe(`Next: start the server with OPENPALS_SECRETS_FILE=${secretsFile}`);
    if (posix) expect(statSync(secretsFile).mode & 0o777).toBe(0o600);
    expect(readFileSync(secretsFile, "utf8")).toBe([
      "OPENPALS_OPENAI_API_KEY=sk-proj-fixture-openai", "XAI_API_KEY=xai-fixture-config", "OPENPALS_TTS_KEY=sk_fixture_tts", "COMPOSIO_API_KEY=ak_fixture",
      `OPENPALS_LOGINS_KEY=${legacy}`, "",
    ].join("\n"));
    expect(config()).toEqual({
      openai: {}, composio: { userId: "fixture-user" }, tts: { voice: "fixture-voice" }, mistral: { key: "" },
      xai: { url: "https://xai.example.test" }, features: { browser: true },
    });
    expect(readdirSync(dataDir)).not.toContain(LOGINS_KEY_FILE);

    const secrets = readServerSecrets({ dataDir, dockerDir: join(dir, "none"), env: { OPENPALS_SECRETS_FILE: secretsFile } });
    expect(secrets.fromFiles.get("OPENPALS_OPENAI_API_KEY")).toBe("sk-proj-fixture-openai");
    expect(new LoginStore({ dataDir, key: secrets.loginsKey }).list()).toHaveLength(1);

    const again = cli("move", "--secrets-file", secretsFile, "--json");
    expect(again.json()).toMatchObject({ moved: [], alreadyThere: [], conflicts: [], loginsKey: "none" });
  });

  it("keeps what the secrets file already holds, and leaves a different value in config.json", () => {
    mkdirSync(join(dir, "etc", "openpals"), { recursive: true });
    writeFileSync(secretsFile, "# mine\nOPENPALS_OPENAI_API_KEY=sk-proj-fixture-openai\nCOMPOSIO_API_KEY=ak_other", { mode: 0o600 });
    if (posix) chmodSync(secretsFile, 0o600);
    const run = cli("move", "--secrets-file", secretsFile, "--json");
    expect(run.json()).toMatchObject({ moved: ["XAI_API_KEY", "OPENPALS_TTS_KEY"], alreadyThere: ["OPENPALS_OPENAI_API_KEY"], conflicts: ["COMPOSIO_API_KEY"] });
    expect(readFileSync(secretsFile, "utf8").startsWith("# mine\nOPENPALS_OPENAI_API_KEY=sk-proj-fixture-openai\nCOMPOSIO_API_KEY=ak_other\nXAI_API_KEY=")).toBe(true);
    expect(config().composio).toEqual({ apiKey: "ak_fixture", userId: "fixture-user" });
    expect(config().openai).toEqual({});
  });

  it("refuses a path inside the data dir, a file others can open, no path, and a running server", () => {
    expect(cli("move", "--secrets-file", join(dataDir, "secrets.env")).err[0]).toContain("is inside the data dir");
    expect(cli("move").err[0]).toContain("--secrets-file");
    if (posix) {
      mkdirSync(join(dir, "etc", "openpals"), { recursive: true });
      writeFileSync(secretsFile, "", { mode: 0o644 });
      chmodSync(secretsFile, 0o644);
      expect(cli("move", "--secrets-file", secretsFile).err[0]).toContain("chmod 600");
      chmodSync(secretsFile, 0o600);
    }
    const before = snapshot();
    const lease = acquireDataDirLease(dataDir);
    try {
      const running = cli("move", "--secrets-file", secretsFile, "--json");
      expect(running.code).toBe(1);
      expect(running.json().error).toContain("Stop the server");
    } finally {
      lease.release();
    }
    expect(snapshot()).toEqual(before);
  });
});

describe("openpals secrets rekey-logins", () => {
  it("needs a key outside the data dir, re-keys on request, and a dry run changes nothing", () => {
    expect(cli("rekey-logins").err[0]).toContain("No saved-logins key is set outside the data dir");
    const keyFile = join(dir, "logins.key");
    writeFileSync(keyFile, `${"cd".repeat(32)}\n`, { mode: 0o600 });
    if (posix) chmodSync(keyFile, 0o600);
    const env = { OPENPALS_LOGINS_KEY_FILE: keyFile };
    const run = (...argv: string[]) => {
      const out: string[] = [];
      return { code: runSecretsCli([...argv, "--data-dir", dataDir], { log: (line) => out.push(line), error: (line) => out.push(line) }, env), out };
    };
    const before = snapshot();
    expect(run("rekey-logins", "--dry-run").out).toEqual([
      "Would seal the saved logins with the key set outside the data dir.", "Would delete the data dir's own logins key.", "Dry run: nothing was changed.",
    ]);
    expect(snapshot()).toEqual(before);
    expect(run("rekey-logins").code).toBe(0);
    expect(readdirSync(dataDir).sort()).toEqual(["config.json", LOGINS_FILE].sort());
    expect(new LoginStore({ dataDir, key: "cd".repeat(32) }).list()).toHaveLength(1);
  });
});
