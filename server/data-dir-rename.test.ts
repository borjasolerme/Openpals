// A server on a machine set up before the rename: only ~/.openmausbot exists, and the settings use the new OPENPALS_ names.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { removeTempDir, waitForExit } from "./testing/cleanup.ts";

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SERVER_DIR, "..");
const PORT = 18800 + Math.floor(Math.random() * 10_000);
const WEBHOOK_PORT = 39000 + Math.floor(Math.random() * 10_000);

let home: string;
let child: ChildProcess;
let stderr = "";
let health: { app?: string } = {};

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), "omb-rename-test-"));
  const old = join(home, ".openmausbot");
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, "config.json"), JSON.stringify({ instances: { fixture: { driver: "migration-test-shadow" } } }));
  writeFileSync(join(old, "environment-id"), "4f0d5a52-1d3c-4e6f-8a2b-0c9d8e7f6a5b\n");
  writeFileSync(join(old, "keep-me.txt"), "still here");
  child = spawn(process.execPath, [join(SERVER_DIR, "index.ts")], {
    cwd: ROOT,
    env: {
      ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
      HOME: home,
      USERPROFILE: home,
      OPENPALS_PORT: String(PORT),
      OPENPALS_WEBHOOK_PORT: String(WEBHOOK_PORT),
      OMB_BROWSER_CONNECTION: join(home, "browser-test-connection.json"),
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
  it("listens on the port named by OPENPALS_PORT", () => {
    expect(health.app).toBe("openmausbot");
  });

  it("keeps running from ~/.openmausbot with its environment, and makes no ~/.openpals", () => {
    const old = join(home, ".openmausbot");
    expect(existsSync(join(home, ".openpals"))).toBe(false);
    expect(readFileSync(join(old, "keep-me.txt"), "utf8")).toBe("still here");
    expect(readFileSync(join(old, "environment-id"), "utf8").trim()).toBe("4f0d5a52-1d3c-4e6f-8a2b-0c9d8e7f6a5b");
    expect(existsSync(join(old, "events"))).toBe(true);
  });
});
