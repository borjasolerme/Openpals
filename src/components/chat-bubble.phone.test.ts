import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOT_BUBBLE_MAX, BUBBLE_MAX, MESSAGE_LINE, SIMPLE_BOT_BUBBLE_MAX, SIMPLE_BUBBLE_MAX } from "./chat-bubble";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const phone = css.slice(css.indexOf("@media (width < 40rem) {\n  :root,\n  :root[data-chat-width]"));
const phoneBlock = phone.slice(0, phone.indexOf("\n}\n"));

describe("message width on a phone", () => {
  it("caps a bot's bubble by its own share and the person's by theirs", () => {
    expect(SIMPLE_BOT_BUBBLE_MAX).toContain("var(--chat-bot-bubble-pct)");
    expect(BOT_BUBBLE_MAX).toContain("var(--chat-bot-bubble-pct)");
    expect(SIMPLE_BUBBLE_MAX).toContain("var(--chat-bubble-pct)");
    expect(BUBBLE_MAX).toContain("var(--chat-bubble-pct)");
    expect(SIMPLE_BUBBLE_MAX).toContain("calc(100%-var(--chat-bubble-gutter))");
  });

  it("lets a bot's words run the column, the person's up to 88%, and drops the hover gutter, at every chat width", () => {
    expect(phoneBlock).toContain("--chat-bot-bubble-pct: 100%;");
    expect(phoneBlock).toContain("--chat-bubble-pct: 88%;");
    expect(phoneBlock).toContain("--chat-card-pct: 100%;");
    expect(phoneBlock).toContain("--chat-bubble-gutter: 0px;");
  });

  it("wraps a row's actions under its bubble instead of squeezing the bubble beside them", () => {
    expect(MESSAGE_LINE).toContain("max-sm:flex-wrap");
  });

  it("keeps the desktop caps and gutter outside the phone query", () => {
    const root = css.slice(css.indexOf(":root {\n  --chat-bubble-max: 35rem;"));
    expect(root.slice(0, root.indexOf("}"))).toMatch(/--chat-bubble-pct: 80%;[\s\S]*--chat-bot-bubble-pct: var\(--chat-bubble-pct\);[\s\S]*--chat-bubble-gutter: 82px;/);
  });
});
