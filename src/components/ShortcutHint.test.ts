import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShortcutHint } from "./ShortcutHint";

afterEach(() => vi.unstubAllGlobals());

const caps = (id: string) => {
  const html = renderToStaticMarkup(createElement(ShortcutHint, { id }));
  return { html, keys: [...html.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g)].map((match) => match[1]) };
};

describe("shortcut hints", () => {
  it.each([
    ["darwin", "⌘"],
    ["win32", "Ctrl"],
    ["linux", "Ctrl"],
  ])("draws the existing bindings as key caps on %s, out of the accessible name", (platform, modifier) => {
    vi.stubGlobal("window", { ogb: { platform } });
    expect(caps("new-bot").keys).toEqual([modifier, "N"]);
    expect(caps("shortcuts-cheat-sheet").keys).toEqual([modifier, "/"]);
    expect(caps("close-panel").keys).toEqual(["Esc"]);
    expect(caps("new-bot").html).toMatch(/^<span aria-hidden="true"/);
  });

  it("does not invent a hint for an unknown action", () => {
    expect(caps("not-a-binding").html).toBe("");
  });
});
