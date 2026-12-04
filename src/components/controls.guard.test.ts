import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");

interface Tag { at: string; file: string; classes: string[] }

const tags: Tag[] = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
  .flatMap((name) => {
    const source = readFileSync(join(src, name), "utf8");
    return [...source.matchAll(/<(?:button|a|label)\b/g)].map((match) => {
      let depth = 0;
      let end = match.index;
      for (; end < source.length; end++) {
        if (source[end] === "{") depth++;
        else if (source[end] === "}") depth--;
        else if (source[end] === ">" && depth === 0) break;
      }
      const text = source.slice(match.index, end);
      const line = source.slice(0, match.index).split("\n").length;
      const classes = [...text.matchAll(/["'`]([^"'`]*)["'`]/g)].flatMap((literal) => literal[1]!.split(/\s+/)).filter(Boolean);
      return { at: `${name}:${line}`, file: name, classes };
    });
  });

const OWN_LOOK: Record<string, string> = {
  [join("components", "ui", "SegmentedControl.tsx")]: "the chosen segment is a raised thumb on its track",
  [join("components", "SimpleModelMenu.tsx")]: "a segment inside the menu's own rounded track",
  [join("components", "bot-panel", "rows.tsx")]: "a segment inside the panel's own rounded track",
  [join("components", "ComposerAttachments.tsx")]: "the remove button overlaps the attachment's corner and needs a solid backing",
};

const shared = (tag: Tag) => tag.classes.some((name) => /^ui-(?:button|icon-button|chip|pill)\b/.test(name));
const SURFACE = /^(?:[a-z-]+:)*bg-(?:control|raised|raised-hover|inset|card|panel|menu)(?:\/\d+)?$/;
const WASH = /^bg-fill(?:-subtle|-strong|-bold)?$/;

describe("buttons, links and labels", () => {
  it("never paint themselves in a surface colour: controls use Button, IconButton or Chip, and rows use the ink washes", () => {
    const painted = tags.filter((tag) => !shared(tag) && !OWN_LOOK[tag.file] && tag.classes.some((name) => SURFACE.test(name)));
    expect(painted.map(({ at }) => at)).toEqual([]);
  });

  it("are never a hand-made pill", () => {
    const pills = tags.filter((tag) => !shared(tag) && !OWN_LOOK[tag.file]
      && tag.classes.includes("rounded-full")
      && tag.classes.some((name) => WASH.test(name))
      && tag.classes.some((name) => /^(?:px|ps|pe)-/.test(name)));
    expect(pills.map(({ at }) => at)).toEqual([]);
  });
});
