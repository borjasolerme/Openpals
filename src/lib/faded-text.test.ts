import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { SKIN_IDS } from "./skins";
import { contrast, css, declarations, skinTokens } from "../../scripts/skin-tokens.mjs";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");

const SURFACES = ["app", "panel", "raised", "raised-hover", "card", "inset", "composer", "menu"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

// WCAG 1.4.11 asks nothing of a purely decorative mark; each exemption is named so a new one must be argued for.
const DECORATIVE: Record<string, string> = {
  "components/TeamCanvas.tsx text-ink-secondary/35": "decorative connector",
  "components/routines/CalendarSidebar.tsx text-ink-secondary/35": "decorative drag grip",
};

describe("faded text", () => {
  it("declares a tertiary ink in the theme, so Tailwind generates text-ink-tertiary", () => {
    expect(declarations(css.match(/@theme\s*\{([^}]*)\}/)?.[1] ?? "")["--color-ink-tertiary"]).toBeDefined();
  });

  it.each([...SKIN_IDS])("gives %s a tertiary ink that clears 4.5:1 on every text surface", (id) => {
    const tokens = skinTokens(id);
    for (const surface of SURFACES) {
      const ratio = contrast(tokens["--color-ink-tertiary"]!, tokens[`--color-${surface}`]!);
      expect(ratio, `${id} ink-tertiary on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the tertiary ink quieter than the secondary ink on the app ground", () => {
    for (const id of SKIN_IDS) {
      const tokens = skinTokens(id);
      const app = tokens["--color-app"]!;
      expect(contrast(tokens["--color-ink-tertiary"]!, app), id).toBeLessThanOrEqual(contrast(tokens["--color-ink-secondary"]!, app)!);
    }
  });

  it("repaints the tertiary ink inside Daylight's inverted bubble", () => {
    const bubble = css.match(/@scope \(\[data-skin="daylight"\]\) to \(\[data-skin\]\)\s*\{\s*\.bg-bubble-user\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(declarations(bubble)["--color-ink-tertiary"]).toBeDefined();
  });

  it("never fades the secondary ink with an opacity modifier", () => {
    const faded: string[] = [];
    for (const file of sources(src)) {
      // DECORATIVE names files with "/"; relative() joins with "\" on Windows
      const where = relative(src, file).split(sep).join("/");
      readFileSync(file, "utf8").split("\n").forEach((line, index) => {
        for (const [utility, variants] of line.matchAll(/(?<![\w-])((?:[\w-]+:)*)text-ink-secondary\/[\w.[\]]+/g)) {
          // WCAG 1.4.3 exempts a disabled control's text
          if (variants.split(":").includes("disabled")) continue;
          if (`${where} ${utility}` in DECORATIVE) continue;
          faded.push(`${where}:${index + 1} ${utility}`);
        }
      });
    }
    expect(faded).toEqual([]);
  });
});
