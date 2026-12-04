import { join } from "node:path";
import { expect, it } from "vitest";

import { defaultCompanionDir } from "../src/state.ts";

const home = join("/home", "ada");
const exists = (...dirs: string[]) => (dir: string) => dirs.includes(dir);

it("keeps an older install's paired devices in ~/.openmausbot-companion, and otherwise uses ~/.openpals-companion", () => {
  expect(defaultCompanionDir(home, exists())).toBe(join(home, ".openpals-companion"));
  expect(defaultCompanionDir(home, exists(join(home, ".openmausbot-companion")))).toBe(join(home, ".openmausbot-companion"));
  expect(defaultCompanionDir(home, exists(join(home, ".openpals-companion"), join(home, ".openmausbot-companion")))).toBe(join(home, ".openpals-companion"));
});
