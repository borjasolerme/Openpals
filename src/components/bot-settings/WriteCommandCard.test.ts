import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { Bot } from "@/state/store-types";

vi.mock("./BotEditorContext", () => ({ useBotEditor: () => ({ request: vi.fn() }) }));

const { WriteCommandCard } = await import("./WriteCommandCard");

describe("WriteCommandCard", () => {
  it("offers a name, a description, and instructions with an {input} hint, and starts unsaveable", () => {
    const markup = renderToStaticMarkup(createElement(WriteCommandCard, { bot: { id: "b1" } as Bot, taken: [], onSaved: () => {} }));
    expect(markup).toContain("Write a command");
    expect(markup).toContain('aria-label="Command name"');
    expect(markup).toContain('aria-label="What it does"');
    expect(markup).toContain('aria-label="Instructions"');
    expect(markup).toContain("{input}");
    expect(markup).toMatch(/<button type="submit" class="ui-button[^"]*" disabled="">Save command<\/button>/);
  });
});
