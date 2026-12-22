import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const hexes = (text: string) => Array.from(text.matchAll(/#[0-9a-f]{6}\b/gi), ([hex]) => hex.toLowerCase());

const appColors = hexes(read("../../../src/lib/mascot.ts").match(/BOT_COLORS = \{[^}]*\}/)?.[0] ?? "");
const accentIn = (css: string, name: string) => css.match(new RegExp(`${name}: (#[0-9a-f]{6})`, "i"))?.[1].toLowerCase();

describe("the landing page uses the app's palette", () => {
  it.each(readdirSync(new URL("../public/mascots/", import.meta.url)))("%s", (file) => {
    const body = hexes(read(`../public/mascots/${file}`)).filter((hex) => hex !== "#ffffff");
    expect(body.length).toBeGreaterThan(0);
    expect(body.filter((hex) => !appColors.includes(hex))).toEqual([]);
  });

  it("has the app's accent", () => {
    expect(read("../../../src/styles.css")).toContain("--color-accent: var(--blue-fill);");
    const accent = accentIn(read("../../../src/palette.css"), "--blue-fill");
    expect(accent).toBeDefined();
    expect(accentIn(read("../app/globals.css"), "--accent")).toBe(accent);
  });
});
