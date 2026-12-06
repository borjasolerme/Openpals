import { join } from "node:path";
import { expect, it } from "vitest";

import { FORMER_COMPANION_DIR_NAME } from "../src/former-names.ts";
import { defaultCompanionDir } from "../src/state.ts";

const home = join("/home", "ada");
const current = join(home, ".openpals-companion");
const former = join(home, FORMER_COMPANION_DIR_NAME);
const exists = (...dirs: string[]) => (dir: string) => dirs.includes(dir);

it("moves the paired devices a companion from before the rename left, once, and uses them in place when it cannot", () => {
  const moves: string[][] = [];
  const move = (from: string, to: string) => { moves.push([from, to]); };
  expect(defaultCompanionDir(home, exists(), move)).toBe(current);
  expect(defaultCompanionDir(home, exists(current, former), move)).toBe(current);
  expect(moves).toEqual([]);
  expect(defaultCompanionDir(home, exists(former), move)).toBe(current);
  expect(moves).toEqual([[former, current]]);
  expect(defaultCompanionDir(home, exists(former), () => { throw new Error("busy"); })).toBe(former);
});
