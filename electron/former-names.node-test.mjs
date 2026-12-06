import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { acquireDataDirLease, adoptFormerDataDir, MOVED_FROM_NAME } from "./data-dir-lease.mjs";
import {
  adoptFormerEnv, currentEnvName, currentFormatId, currentStorageKey, FORMER_DATA_DIR_NAME, FORMER_LEASE_NAME, formerEnvNames,
  withCurrentFormat,
} from "./former-names.mjs";

const roots = [];
test.after(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }); });

function home() {
  const root = mkdtempSync(path.join(tmpdir(), "openpals-former-names-"));
  roots.push(root);
  return root;
}

test("a setting written under any former prefix is read under OPENPALS_", () => {
  for (const former of ["OPENMAUSBOT_PORT", "OPENMAUS_PORT", "OMB_PORT"]) assert.equal(currentEnvName(former), "OPENPALS_PORT");
  assert.equal(currentEnvName("OPENPALS_PORT"), "OPENPALS_PORT");
  assert.equal(currentEnvName("PATH"), "PATH");
  assert.equal(currentEnvName("OMB_"), "OMB_");
  assert.deepEqual(formerEnvNames("OPENPALS_PORT"), ["OPENMAUSBOT_PORT", "OPENMAUS_PORT", "OMB_PORT"]);
  assert.deepEqual(formerEnvNames("PATH"), []);
});

test("the OPENPALS_ value wins, and no former name is left for a child process to inherit", () => {
  const env = adoptFormerEnv({ OMB_PORT: "8799", OPENPALS_PORT: "9000", OMB_ANTHROPIC_API_KEY: "secret", OPENMAUSBOT_TOKEN: "t", PATH: "/bin" });
  assert.deepEqual(env, { OPENPALS_PORT: "9000", OPENPALS_ANTHROPIC_API_KEY: "secret", OPENPALS_TOKEN: "t", PATH: "/bin" });
});

test("a browser-storage key saved under a former prefix maps to the key the page reads", () => {
  assert.equal(currentStorageKey("omb-drafts"), "openpals-drafts");
  assert.equal(currentStorageKey("omb:route"), "openpals:route");
  assert.equal(currentStorageKey("openmausbot.sidebarDensity"), "openpals.sidebarDensity");
  assert.equal(currentStorageKey("openpals-drafts"), "openpals-drafts");
  assert.equal(currentStorageKey("theme"), "theme");
});

test("a file's former format id reads as the current one, and nothing else changes", () => {
  const former = "openmaus.package";
  assert.equal(currentFormatId(former), "openpals.package");
  assert.equal(currentFormatId("openpals.package"), "openpals.package");
  assert.equal(currentFormatId(7), 7);
  assert.deepEqual(withCurrentFormat({ format: former, version: 2 }), { format: "openpals.package", version: 2 });
  const untouched = { format: "openpals.team", version: 1 };
  assert.equal(withCurrentFormat(untouched), untouched);
  assert.equal(withCurrentFormat("text"), "text");
});

test("the folder made under the former name moves to ~/.openpals once, with a note of where it was", () => {
  const root = home();
  const former = path.join(root, FORMER_DATA_DIR_NAME);
  const current = path.join(root, ".openpals");
  mkdirSync(former);
  writeFileSync(path.join(former, "bots.json"), "[]");
  assert.equal(adoptFormerDataDir(current), former);
  assert.equal(existsSync(former), false);
  assert.equal(readFileSync(path.join(current, "bots.json"), "utf8"), "[]");
  assert.equal(readFileSync(path.join(current, MOVED_FROM_NAME), "utf8"), former);
  assert.equal(adoptFormerDataDir(current), null);
});

test("nothing moves when ~/.openpals already exists, or the folder asked for has another name", () => {
  const root = home();
  const former = path.join(root, FORMER_DATA_DIR_NAME);
  mkdirSync(former);
  assert.equal(adoptFormerDataDir(path.join(root, "work")), null);
  mkdirSync(path.join(root, ".openpals"));
  assert.equal(adoptFormerDataDir(path.join(root, ".openpals")), null);
  assert.equal(existsSync(former), true);
});

test("a folder a server from before the rename still runs on is neither moved nor shared", () => {
  const root = home();
  const former = path.join(root, FORMER_DATA_DIR_NAME);
  mkdirSync(former);
  const held = acquireDataDirLease(former);
  renameSync(path.join(former, "openpals-server.lease"), path.join(former, FORMER_LEASE_NAME));
  try {
    assert.equal(adoptFormerDataDir(path.join(root, ".openpals")), null);
    assert.equal(existsSync(former), true);
    assert.throws(() => acquireDataDirLease(former), /before the rename is running/);
  } finally {
    renameSync(path.join(former, FORMER_LEASE_NAME), path.join(former, "openpals-server.lease"));
    held.release();
  }
});

test("the lock a stopped server from before the rename left behind is cleared", () => {
  const root = home();
  const dataDir = path.join(root, "data");
  mkdirSync(dataDir);
  const first = acquireDataDirLease(dataDir);
  const record = JSON.parse(readFileSync(path.join(dataDir, "openpals-server.lease"), "utf8"));
  first.release();
  writeFileSync(path.join(dataDir, FORMER_LEASE_NAME), JSON.stringify({ ...record, pid: 2 ** 22 - 1 }));
  const lease = acquireDataDirLease(dataDir);
  assert.equal(existsSync(path.join(dataDir, FORMER_LEASE_NAME)), false);
  lease.release();
});
