import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("keeps every skin's text and controls readable on its surfaces", () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/check-skin-contrast.mjs", import.meta.url))], { encoding: "utf8" });
  expect(status, stdout + stderr).toBe(0);
});
