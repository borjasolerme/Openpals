import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { OwnedFile } from "./atomic.ts";

const dir = mkdtempSync(join(tmpdir(), "openpals-owned-file-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("a registry save that failed", () => {
  it("is written over by the next save of memory, even when memory went back to the text written before it", () => {
    const file = new OwnedFile(join(dir, "probe.json"));
    file.loaded("same");
    expect(file.write("same"), "unchanged text is skipped").toBe(false);
    const failing = new OwnedFile(join(dir, "no-such-folder", "x.json"));
    failing.loaded("same");
    expect(() => failing.write("other")).toThrow();
    mkdirSync(join(dir, "no-such-folder"), { recursive: true });
    expect(failing.write("same"), "after a failed write, even the old text is written").toBe(true);
  });
});
