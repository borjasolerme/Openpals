// A server started on a machine set up before the rename: the data folder and the settings still carry the former names.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { removeTempDir, waitForExit } from "./testing/cleanup.ts";
import { FORMER_DATA_DIR_NAME, formerEnvNames } from "../electron/former-names.mjs";

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SERVER_DIR, "..");
const PORT = 18800 + Math.floor(Math.random() * 10_000);
const WEBHOOK_PORT = 39000 + Math.floor(Math.random() * 10_000);

let home: string;
let child: ChildProcess;
let stderr = "";
let health: { app?: string } = {};

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), "openpals-rename-test-"));
  const former = join(home, FORMER_DATA_DIR_NAME);
  mkdirSync(former, { recursive: true });
  writeFileSync(join(former, "config.json"), JSON.stringify({ instances: { fixture: { driver: "migration-test-shadow", config: { apiKeyEnv: formerEnvNames("OPENPALS_OPENAI_API_KEY")[2] } } } }));
  writeFileSync(join(former, "environment-id"), "4f0d5a52-1d3c-4e6f-8a2b-0c9d8e7f6a5b\n");
  writeFileSync(join(former, "keep-me.txt"), "still here");
  child = spawn(process.execPath, [join(SERVER_DIR, "index.ts")], {
    cwd: ROOT,
    env: {
      ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
      HOME: home,
      USERPROFILE: home,
      [formerEnvNames("OPENPALS_PORT")[2]]: String(PORT),
      [formerEnvNames("OPENPALS_WEBHOOK_PORT")[2]]: String(WEBHOOK_PORT),
      [formerEnvNames("OPENPALS_BROWSER_CONNECTION")[2]]: join(home, "browser-test-connection.json"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr?.on("data", (chunk) => (stderr += String(chunk)));
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/health`);
      if (res.ok) {
        health = await res.json() as { app?: string };
        return;
      }
    } catch {
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not start:\n${stderr}`);
}, 30_000);

afterAll(async () => {
  await waitForExit(child, { signal: "SIGTERM" });
  await removeTempDir(home);
});

describe("a data folder from before the rename", () => {
  const current = () => join(home, ".openpals");

  it("listens on the port a setting under its former name gives", () => {
    expect(health.app).toBe("openmausbot");
  });

  it("is moved to ~/.openpals whole, and the former folder is gone", () => {
    expect(existsSync(join(home, FORMER_DATA_DIR_NAME))).toBe(false);
    expect(readFileSync(join(current(), "keep-me.txt"), "utf8")).toBe("still here");
    expect(readFileSync(join(current(), "environment-id"), "utf8").trim()).toBe("4f0d5a52-1d3c-4e6f-8a2b-0c9d8e7f6a5b");
    expect(existsSync(join(current(), "events"))).toBe(true);
    expect(existsSync(join(current(), "moved-from"))).toBe(false);
  });

  it("has its saved key names under the current prefix", () => {
    const config = JSON.parse(readFileSync(join(current(), "config.json"), "utf8")) as { instances: { fixture: { config: { apiKeyEnv: string } } } };
    expect(config.instances.fixture.config.apiKeyEnv).toBe("OPENPALS_OPENAI_API_KEY");
  });
});
