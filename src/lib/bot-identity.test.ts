import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { contrastRatio, mixSrgb, toneForSurface } from "./color-contrast";
import { BOT_COLORS, BOT_COLOR_NAMES } from "./mascot";
import { SKIN_IDS } from "./skins";
import { css, skinTokens } from "../../scripts/skin-tokens.mjs";

describe("room speaker colors", () => {
  it("gives chat text a taller line box without changing the type size", () => {
    expect(css).toMatch(/\.chat-text,\s*\.chat-md\s*\{\s*line-height:\s*1\.6;/);
  });

  it("names each bot with a class that reads the skin token", () => {
    for (const color of BOT_COLOR_NAMES) {
      expect(css).toContain(`.bot-identity[data-bot-color="${color}"] { color: var(--identity-${color}); }`);
    }
  });

  it("applies chat colors outside window drag controls", async () => {
    const window = new Window();
    try {
      const sheet = new window.CSSStyleSheet();
      sheet.replaceSync(css);
      const selectors = Array.from(sheet.cssRules).flatMap((rule) => "selectorText" in rule ? [rule.selectorText] : []);
      expect(selectors).toContain('.bot-identity[data-bot-color="blue"]');
      expect(selectors).toContain(".user-bubble-colored .mention-highlight");
    } finally {
      await window.happyDOM.close();
    }
  });

  it.each(SKIN_IDS.flatMap((id) => BOT_COLOR_NAMES.map((color) => [id, color] as const)))(
    "gives %s × %s a name color that clears 4.5:1 on the thread",
    (id, color) => {
      const tokens = skinTokens(id);
      const ink = tokens[`--identity-${color}`];
      const app = tokens["--color-app"];
      expect(ink, id).toBe(toneForSurface(BOT_COLORS[color], app!).toLowerCase());
      expect(contrastRatio(ink!, app!)).toBeGreaterThanOrEqual(4.5);
      const highlight = mixSrgb("#ffffff", ink!, 0.18);
      const shadow = mixSrgb("#000000", ink!, 0.18);
      expect(contrastRatio(highlight, app!)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(shadow, app!)).toBeGreaterThanOrEqual(3);
    },
  );
});
