// A real server started with a secrets file outside its data dir. Fixture keys only; nothing reaches a provider.
import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";

import { verificationServerArgs, verificationServerEnvironment } from "../scripts/control-openpals.ts";
import { removeTempDir, waitForExit } from "./testing/cleanup.ts";
import { freePortBlock } from "./testing/ports.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
let dir: string;
let child: ChildProcess | undefined;
let output = "";

async function start(env: Record<string, string>) {
  const dataDir = join(dir, "data");
  mkdirSync(join(dataDir, "tmp"), { recursive: true });
  const port = await freePortBlock([0, 1]);
  const childEnv = { ...verificationServerEnvironment({}, dataDir, port), ...env };
  output = "";
  child = spawn(process.execPath, verificationServerArgs(childEnv), { cwd: ROOT, env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout!.on("data", (chunk) => { output += String(chunk); });
  child.stderr!.on("data", (chunk) => { output += String(chunk); });
  return { dataDir, url: `http://127.0.0.1:${port}` };
}

afterEach(async () => {
  if (child) await waitForExit(child, { signal: "SIGTERM" });
  child = undefined;
  await removeTempDir(dir);
});

it.skipIf(process.platform === "win32")("serves keys from a secrets file as set outside the app and never saves over them", async () => {
  dir = mkdtempSync(join(tmpdir(), "openpals-secrets-e2e-"));
  mkdirSync(join(dir, "data"));
  writeFileSync(join(dir, "data", "config.json"), JSON.stringify({ openai: { key: "sk-proj-fixture-legacy" }, mistral: { key: "fixture-mistral" } }), { mode: 0o600 });
  const secretsFile = join(dir, "secrets.env");
  writeFileSync(secretsFile, "OPENPALS_OPENAI_API_KEY=sk-proj-fixture-outside\n", { mode: 0o600 });
  chmodSync(secretsFile, 0o600);
  const { dataDir, url } = await start({ OPENPALS_SECRETS_FILE: secretsFile });
  const api = async (method: string, body?: unknown) => {
    const response = await fetch(`${url}/api/config`, {
      method, headers: { "content-type": "application/json", origin: url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10_000),
    });
    return { status: response.status, body: await response.json() as Record<string, any> };
  };
  await expect.poll(async () => { try { return (await api("GET")).status; } catch { return 0; } }, { timeout: 20_000 }).toBe(200);

  const status = (await api("GET")).body;
  expect(status.secretsOutside).toEqual(["OPENPALS_OPENAI_API_KEY"]);
  expect(status.openai).toEqual({ configured: true, last4: "side" });
  expect(JSON.stringify(status)).not.toContain("fixture-outside");
  expect(output).toContain(`secrets: 1 from ${secretsFile}`);

  const before = readFileSync(join(dataDir, "config.json"), "utf8");
  const refused = await api("PUT", { openai: { key: "sk-proj-fixture-typed" } });
  expect(refused).toMatchObject({ status: 409, body: { code: "secret_set_outside", error: expect.stringContaining("OPENPALS_OPENAI_API_KEY is set outside the app") } });
  expect(readFileSync(join(dataDir, "config.json"), "utf8")).toBe(before);

  expect((await api("PUT", { openai: { key: "" }, mistral: { key: "fixture-mistral-new" } })).status).toBe(200);
  const saved = JSON.parse(readFileSync(join(dataDir, "config.json"), "utf8"));
  expect(saved.openai.key).toBe("sk-proj-fixture-legacy");
  expect(saved.mistral.key).toBe("fixture-mistral-new");
  expect((await api("GET")).body.openai.configured).toBe(true);
}, 40_000);

it.skipIf(process.platform === "win32")("does not start with a secrets file other users can open", async () => {
  dir = mkdtempSync(join(tmpdir(), "openpals-secrets-e2e-"));
  const secretsFile = join(dir, "secrets.env");
  writeFileSync(secretsFile, "OPENPALS_OPENAI_API_KEY=sk-proj-fixture-outside\n");
  chmodSync(secretsFile, 0o644);
  await start({ OPENPALS_SECRETS_FILE: secretsFile });
  const code = await new Promise<number | null>((resolve) => child!.once("exit", (exit) => resolve(exit)));
  expect(code).toBe(1);
  expect(output).toContain(`secrets: The secrets file ${secretsFile} can be opened by other users (mode 644). Run: chmod 600 ${secretsFile}`);
  expect(output).not.toContain("fixture-outside");
}, 40_000);
