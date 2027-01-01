import assert from "node:assert/strict";
import test from "node:test";

import { createPermissionWatch, macPermissionsMissing } from "./permission-watch.mjs";

test("reading what macOS lacks never asks for it", () => {
  const asked = [];
  const mac = (trusted, screen) => ({ isTrustedAccessibilityClient: (prompt) => { asked.push(prompt); return trusted; }, getMediaAccessStatus: () => screen });
  assert.deepEqual(macPermissionsMissing(mac(false, "denied")), ["accessibility", "screen"]);
  assert.deepEqual(macPermissionsMissing(mac(true, "not-determined")), ["screen"]);
  assert.deepEqual(macPermissionsMissing(mac(true, "granted")), []);
  assert.deepEqual(asked, [false, false, false]);
});

test("says each permission as it is given, and starts once when none is lacking", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let lacking = ["accessibility", "screen"];
  const said = [];
  const watch = createPermissionWatch({ missing: () => lacking, changed: () => said.push("changed"), granted: () => said.push("granted"), everyMs: 10 });
  watch.begin();
  watch.begin();
  t.mock.timers.tick(30);
  assert.deepEqual(said, []);
  lacking = ["screen"];
  t.mock.timers.tick(30);
  assert.deepEqual(said, ["changed"]);
  lacking = [];
  t.mock.timers.tick(30);
  assert.deepEqual(said, ["changed", "granted"]);
});

test("gives up after its time, and again after that only when begun again", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let at = 0, reads = 0;
  const watch = createPermissionWatch({ missing: () => { reads += 1; return ["screen"]; }, changed() {}, granted() {}, everyMs: 10, forMs: 25, now: () => at });
  watch.begin();
  at = 30;
  t.mock.timers.tick(10);
  const before = reads;
  t.mock.timers.tick(100);
  assert.equal(reads, before);
});
