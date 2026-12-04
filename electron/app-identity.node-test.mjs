import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { adoptOpenpalsEnv, defaultDataDir, isDefaultDataDir, legacyEnvName, resolveDataDir, URL_SCHEMES } from "./app-identity.mjs";

const home = path.join(path.sep, "home", "ada");
const NEW = path.join(home, ".openpals");
const OLD = path.join(home, ".openmausbot");
const existing = (...dirs) => (dir) => dirs.includes(dir);

test("a fresh machine gets ~/.openpals", () => {
  assert.equal(defaultDataDir(home, existing()), NEW);
});

test("an install from before the rename keeps using ~/.openmausbot, untouched", () => {
  assert.equal(defaultDataDir(home, existing(OLD)), OLD);
});

test("once ~/.openpals exists it wins, so the app never runs on two folders", () => {
  assert.equal(defaultDataDir(home, existing(NEW)), NEW);
  assert.equal(defaultDataDir(home, existing(NEW, OLD)), NEW);
});

test("OMB_DATA_DIR still picks the folder, and an empty one counts as unset", () => {
  assert.equal(resolveDataDir({ OMB_DATA_DIR: "/srv/data" }, home, existing(OLD)), "/srv/data");
  assert.equal(resolveDataDir({ OMB_DATA_DIR: "" }, home, existing(OLD)), OLD);
});

test("OPENPALS_DATA_DIR picks the folder once the environment is adopted", () => {
  assert.equal(resolveDataDir(adoptOpenpalsEnv({ OPENPALS_DATA_DIR: "/srv/new" }), home, existing(OLD)), "/srv/new");
});

test("either default folder counts as the default workspace", () => {
  assert.equal(isDefaultDataDir(NEW, home), true);
  assert.equal(isDefaultDataDir(OLD + path.sep, home), true);
  assert.equal(isDefaultDataDir(path.join(home, "work"), home), false);
});

test("OPENPALS_ settings are read under the OMB_ name, and win over it", () => {
  const env = adoptOpenpalsEnv({ OPENPALS_PORT: "9000", OMB_PORT: "8799", OMB_WEBHOOK_PORT: "8800", PATH: "/bin" });
  assert.deepEqual(env, { OMB_PORT: "9000", OMB_WEBHOOK_PORT: "8800", PATH: "/bin" });
});

test("an OMB_ setting alone keeps working", () => {
  assert.deepEqual(adoptOpenpalsEnv({ OMB_PORT: "8799" }), { OMB_PORT: "8799" });
});

test("the headless CLI's own names map to OPENMAUSBOT_", () => {
  assert.equal(legacyEnvName("OPENPALS_URL"), "OPENMAUSBOT_URL");
  assert.equal(legacyEnvName("OPENPALS_TOKEN"), "OPENMAUSBOT_TOKEN");
  assert.equal(legacyEnvName("OPENPALS_MCP_TIMEOUT_MS"), "OPENMAUSBOT_MCP_TIMEOUT_MS");
  assert.equal(legacyEnvName("OPENPALS_"), null);
  assert.equal(legacyEnvName("PATH"), null);
});

test("no OPENPALS_ name is left behind for a child process to inherit past the OMB_ filters", () => {
  const env = adoptOpenpalsEnv({ OPENPALS_ANTHROPIC_API_KEY: "secret", OPENPALS_TOKEN: "t" });
  assert.deepEqual(Object.keys(env).sort(), ["OMB_ANTHROPIC_API_KEY", "OPENMAUSBOT_TOKEN"]);
});

test("both link schemes are registered, the new one first", () => {
  assert.deepEqual([...URL_SCHEMES], ["openpals", "openmausbot"]);
});
