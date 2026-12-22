import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = new URL("..", import.meta.url).pathname;
const TINT = /(?<![\w:-])bg-(?:danger|warning)\/\d+/;
const BOX_PADDING = /(?<![\w-])(?:p-(?:2\.5|[3-9])|py-(?:2|2\.5|[3-9]))(?![\w.])/;

const tintedBoxes = (source: string) => [...source.matchAll(/"[^"\n]*"|`[^`]*`/g)].map(([text]) => text).filter((text) => TINT.test(text) && BOX_PADDING.test(text));

describe("notices", () => {
  it("recognises a tinted box and leaves a small status label alone", () => {
    expect(tintedBoxes('className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-danger"')).toHaveLength(1);
    expect(tintedBoxes('className="rounded-md bg-danger/12 px-1.5 py-0.5 text-danger"')).toEqual([]);
    expect(tintedBoxes('className="p-3 hover:bg-danger/10"')).toEqual([]);
  });

  it("are a Banner, a ChatNotice, a Note or an ErrorLine, never a box tinted red or amber", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx") && !file.includes(".test."));
    expect(files.length).toBeGreaterThan(200);
    expect(files.flatMap((file) => tintedBoxes(readFileSync(join(SRC, file), "utf8")).map((text) => `${file}: ${text}`))).toEqual([]);
  });
});
