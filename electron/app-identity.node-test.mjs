import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { defaultDataDir, isDefaultDataDir, resolveDataDir, URL_SCHEMES } from "./app-identity.mjs";
import { FORMER_DATA_DIR_NAME, FORMER_URL_SCHEME } from "./former-names.mjs";

const home = path.join(path.sep, "home", "ada");
const CURRENT = path.join(home, ".openpals");
const FORMER = path.join(home, FORMER_DATA_DIR_NAME);
const existing = (...dirs) => (dir) => dirs.includes(dir);

test("a fresh machine gets ~/.openpals", () => {
  assert.equal(defaultDataDir(home, existing()), CURRENT);
});

test("a folder that could not be moved yet is used where it is", () => {
  assert.equal(defaultDataDir(home, existing(FORMER)), FORMER);
});

test("once ~/.openpals exists it wins, so the app never runs on two folders", () => {
  assert.equal(defaultDataDir(home, existing(CURRENT)), CURRENT);
  assert.equal(defaultDataDir(home, existing(CURRENT, FORMER)), CURRENT);
});

test("OPENPALS_DATA_DIR picks the folder, and an empty one counts as unset", () => {
  assert.equal(resolveDataDir({ OPENPALS_DATA_DIR: "/srv/data" }, home, existing(FORMER)), "/srv/data");
  assert.equal(resolveDataDir({ OPENPALS_DATA_DIR: "" }, home, existing()), CURRENT);
});

test("either default folder counts as the default workspace", () => {
  assert.equal(isDefaultDataDir(CURRENT, home), true);
  assert.equal(isDefaultDataDir(FORMER + path.sep, home), true);
  assert.equal(isDefaultDataDir(path.join(home, "work"), home), false);
});

test("both link schemes are registered, the current one first", () => {
  assert.deepEqual([...URL_SCHEMES], ["openpals", FORMER_URL_SCHEME]);
});
