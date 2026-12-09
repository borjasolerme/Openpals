import { afterEach, describe, expect, it, vi } from "vitest";

import { openExternalLink } from "./app-links";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a link opened in a browser", () => {
  it("is not handed to window.open unless it is a web address or an email draft", async () => {
    const opened = vi.fn();
    vi.stubGlobal("window", { open: opened, location: { href: "http://127.0.0.1:4100/chat" } });

    await openExternalLink("javascript:alert(1)");
    await openExternalLink("data:text/html,<script></script>");
    await openExternalLink(" javascript:alert(1)");
    await openExternalLink("obsidian://open?vault=notes");
    await openExternalLink("https://example.com/key");
    await openExternalLink("/api/published-pages/x/");
    await openExternalLink("mailto:a@b.c");

    expect(opened.mock.calls.map(([url]) => url)).toEqual(["https://example.com/key", "http://127.0.0.1:4100/api/published-pages/x/", "mailto:a@b.c"]);
    expect(opened).toHaveBeenCalledWith("https://example.com/key", "_blank", "noopener,noreferrer");
  });
});
