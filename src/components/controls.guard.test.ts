import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");

interface Tag { at: string; file: string; element: string; text: string; classes: string[] }

const tags: Tag[] = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
  .flatMap((name) => {
    const source = readFileSync(join(src, name), "utf8");
    const constants = new Map([...source.matchAll(/const ([A-Za-z_]\w*) = "([^"]*)"/g)].map((found) => [found[1]!, found[2]!]));
    return [...source.matchAll(/<(button|a|label|input|textarea|select)\b/g)].map((match) => {
      let depth = 0;
      let end = match.index;
      for (; end < source.length; end++) {
        if (source[end] === "{") depth++;
        else if (source[end] === "}") depth--;
        else if (source[end] === ">" && depth === 0) break;
      }
      const text = source.slice(match.index, end);
      const line = source.slice(0, match.index).split("\n").length;
      const named = [...text.matchAll(/\b[A-Za-z_]\w*\b/g)].map((word) => constants.get(word[0])).filter((value): value is string => value !== undefined);
      const classes = [...text.matchAll(/["'`]([^"'`]*)["'`]/g)].map((literal) => literal[1]!).concat(named).flatMap((value) => value.split(/\s+/)).filter(Boolean);
      return { at: `${name}:${line}`, file: name, element: match[1]!, text, classes };
    });
  });

const OWN_LOOK: Record<string, string> = {
  [join("components", "ui", "SegmentedControl.tsx")]: "the chosen segment is a raised thumb on its track",
  [join("components", "SimpleModelMenu.tsx")]: "a segment inside the menu's own rounded track",
  [join("components", "bot-panel", "rows.tsx")]: "a segment inside the panel's own rounded track",
  [join("components", "onboarding", "WelcomeFlow.tsx")]: "the current step is a raised thumb on the stepper's track, like SegmentedControl",
  [join("components", "ComposerAttachments.tsx")]: "the remove button overlaps the attachment's corner and needs a solid backing",
};

const FIELDS = new Set(["input", "textarea", "select"]);
const isField = (tag: Tag) => FIELDS.has(tag.element)
  && !/type=["'](?:checkbox|radio|file|range|hidden|color)["']/.test(tag.text)
  && !tag.classes.some((name) => name === "sr-only" || name === "opacity-0");
const PAINT = /^(?:[a-z-]+:)*bg-(?:control|raised|raised-hover|inset|card|panel|menu|composer|fill|fill-subtle|fill-strong|fill-bold)(?:\/\d+)?$/;

const shared = (tag: Tag) => tag.classes.some((name) => /^ui-(?:button|icon-button|chip|pill)\b/.test(name));
const SURFACE = /^(?:[a-z-]+:)*bg-(?:control|raised|raised-hover|inset|card|panel|menu)(?:\/\d+)?$/;
const WASH = /^bg-fill(?:-subtle|-strong|-bold)?$/;

describe("buttons, links and labels", () => {
  it("never paint themselves in a surface colour: controls use Button, IconButton or Chip, and rows use the ink washes", () => {
    const painted = tags.filter((tag) => !FIELDS.has(tag.element) && !shared(tag) && !OWN_LOOK[tag.file] && tag.classes.some((name) => SURFACE.test(name)));
    expect(painted.map(({ at }) => at)).toEqual([]);
  });

  it("are never a hand-made pill", () => {
    const pills = tags.filter((tag) => !FIELDS.has(tag.element) && !shared(tag) && !OWN_LOOK[tag.file]
      && tag.classes.includes("rounded-full")
      && tag.classes.some((name) => WASH.test(name))
      && tag.classes.some((name) => /^(?:px|ps|pe)-/.test(name)));
    expect(pills.map(({ at }) => at)).toEqual([]);
  });

  it("draw a text field with the shared field look, or sit bare inside a container that draws it", () => {
    const fields = tags.filter((tag) => isField(tag)
      && !tag.classes.includes("ui-field")
      && !/\bfieldClass\(/.test(tag.text)
      && tag.classes.some((name) => PAINT.test(name)));
    expect(fields.map(({ at }) => at)).toEqual([]);
  });
});
