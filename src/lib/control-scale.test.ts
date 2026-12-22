import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatMarkdown } from "@/components/ChatMarkdown";
import { DigestChip } from "@/components/DigestChip";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import type { Message } from "@/state/store-types";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");
// windows checkouts can carry crlf line endings
const css = readFileSync(join(src, "styles.css"), "utf8").replace(/\r\n/g, "\n");

function rule(selector: string): Record<string, string> {
  const start = css.search(new RegExp(`(?<!,\\n)^  ${selector.replaceAll(".", "\\.")} \\{`, "m"));
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start)).replace(/\/\*[\s\S]*?\*\//g, "");
  return Object.fromEntries(body.split(";").map((line) => line.trim()).filter(Boolean)
    .map((line) => [line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()]));
}

describe("control scale", () => {
  it("steps buttons 24, 32 and 36px and icon buttons 24, 28 and 32px on the control tokens", () => {
    expect(rule(".ui-button,\n  .ui-icon-button")).toMatchObject({ "font-weight": "400", "align-items": "center", "border-radius": "9999px" });
    expect(rule(".ui-button")).toMatchObject({ "min-height": "var(--spacing-control-lg)", "font-size": "var(--text-lg)" });
    expect(rule(".ui-button-sm")).toMatchObject({ "min-height": "var(--spacing-control-sm)", "font-size": "var(--text-sm)" });
    expect(rule(".ui-button-lg")).toMatchObject({ "min-height": "var(--spacing-control-xl)" });
    expect(rule(".ui-icon-button")).toMatchObject({ width: "var(--spacing-control)", "min-height": "var(--spacing-control)" });
    expect(rule(".ui-icon-button-sm")).toMatchObject({ width: "var(--spacing-control-sm)", "min-height": "var(--spacing-control-sm)" });
    expect(rule(".ui-icon-button-lg")).toMatchObject({ width: "var(--spacing-control-lg)", "min-height": "var(--spacing-control-lg)" });
    expect(css).toMatch(/--spacing-control-sm: 24px;\s+--spacing-control: 28px;\s+--spacing-control-lg: 32px;\s+--spacing-control-xl: 36px;/);
  });

  it("fills the primary button with the skin's primary and tints the danger one", () => {
    expect(rule(".ui-button-primary,\n  .ui-icon-button-primary")).toMatchObject({ background: "var(--color-primary)", color: "var(--color-primary-ink)" });
    expect(rule(".ui-button-danger,\n  .ui-icon-button-danger")).toMatchObject({ color: "var(--color-danger-text)" });
    expect(rule(".ui-button-danger").background).toContain("var(--color-danger)");
    expect(rule(".ui-button-destructive").background).toBe("var(--color-danger-fill)");
  });

  it("grows every control to a 44px target on a touch screen", () => {
    const touch = css.slice(css.indexOf("A touch screen gets a 44px target"));
    expect(touch).toMatch(/\.ui-icon-button \{ min-height: var\(--spacing-touch\); \}/);
    expect(css).toContain("--spacing-touch: 44px;");
  });

  it("gives pills, chips, fields and code one size each", () => {
    expect(rule(".ui-chip")).toMatchObject({ "min-height": "var(--spacing-control)", "border-radius": "9999px", "font-size": "var(--text-base)", background: "var(--color-fill)" });
    expect(rule(".ui-pill")).toMatchObject({ "min-height": "var(--spacing-control)", "border-radius": "9999px", "font-size": "var(--text-base)", "font-weight": "400", "align-items": "center" });
    expect(rule(".ui-field")).toMatchObject({ "min-height": "var(--spacing-control-lg)", "border-radius": "var(--radius-lg)", "font-size": "var(--text-base)" });
    expect(rule(".ui-code-chip")).toMatchObject({ "box-decoration-break": "clone", "font-family": "var(--font-mono)", "font-size": "0.86em", "line-height": "1" });
  });

  it("keeps every step on tokens", () => {
    for (const selector of [".ui-button", ".ui-button-primary,\n  .ui-icon-button-primary", ".ui-button-danger", ".ui-button-ghost", ".ui-pill", ".ui-field", ".ui-code-chip"]) {
      expect(Object.values(rule(selector)).join(" "), selector).not.toMatch(/#[0-9a-f]{3,8}\b|(?<!0\.)\b(?!9999px)(?:[2-9]|\d{2,})px\b/i);
    }
  });

  it("is what the shared components render with", () => {
    expect(renderToStaticMarkup(createElement(Button, { variant: "primary", size: "sm" }, "Save"))).toBe('<button type="button" class="ui-button ui-button-primary ui-button-sm">Save</button>');
    expect(renderToStaticMarkup(createElement(Button, null, "Cancel"))).toBe('<button type="button" class="ui-button">Cancel</button>');
    expect(renderToStaticMarkup(createElement(IconButton, { label: "Close", icon: "×", size: "lg" })))
      .toBe('<button type="button" aria-label="Close" title="Close" class="ui-icon-button ui-icon-button-lg">×</button>');
    expect(renderToStaticMarkup(createElement(Input, { size: "sm" }))).toBe('<input class="ui-field ui-field-sm"/>');
  });

  it("is what the digest chip and inline code render with", () => {
    const message: Message = {
      id: "digest", role: "bot", kind: "digest", at: 1,
      digest: { turnId: "t", botId: "b", threadId: "th", at: 1, durationMs: 1, tools: [{ name: "Read", count: 2, failed: 0 }],
        files: { changed: [], added: [], deleted: [] }, memory: [], reply: "", hookCoverage: "preview" },
    };
    expect(renderToStaticMarkup(createElement(DigestChip, { message }))).toMatch(/class="inline-flex h-control-xs /);
    const html = renderToStaticMarkup(createElement(ChatMarkdown, { text: "run `pnpm test` now" }));
    expect(html).toContain('class="ui-code-chip break-words [unicode-bidi:isolate]"');
    expect(html).not.toContain("text-base");
  });
});
