import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Message } from "@/state/store-types";
import type { RowGap } from "./chat-bubble";
import { ComposerReplyStrip, ReplyQuote } from "./ReplyQuote";

setLocale("en");
const target = { id: "m1", role: "bot", kind: "text", at: 1, text: "The user answered your questions.\nSecond line", from: { botId: "w", name: "Willow", color: "green" } } as Message;

describe("composer reply strip", () => {
  const html = renderToStaticMarkup(createElement(ComposerReplyStrip, { message: target, onOpen: () => {}, onClear: () => {} }));

  it("is one outlined strip that leads to the message: arrow, one-line excerpt, x", () => {
    const strip = html.match(/<button[^>]*title="Jump to original message"[^>]*>/)?.[0] ?? "";
    expect(strip).toMatch(/\bring-inset\b/);
    expect(strip).not.toMatch(/(?<!hover:)bg-fill/);
    expect(html).toContain("truncate");
    expect(html).toContain("The user answered your questions.");
    expect(html).toContain('aria-label="Cancel reply"');
  });

  it("names who it answers for screen readers, not as a second visible line", () => {
    expect(html).toMatch(/role="group" aria-label="Replying to Willow"/);
    expect(html).toContain('<span class="sr-only">Replying to Willow: </span>');
  });

  it("mirrors the arrow and keeps the excerpt's own direction in RTL", () => {
    expect(html).toContain("rtl:-scale-x-100");
    expect(html).toContain('dir="auto"');
  });
});

describe("reply quote over a sent message", () => {
  const quote = (message: Partial<Message> = {}) => renderToStaticMarkup(createElement(ReplyQuote, { message: { ...target, ...message }, onJump: () => {} }));

  it("is an outlined pill that says who and what it answers", () => {
    expect(quote()).toMatch(/<button[^>]*class="[^"]*rounded-full[^"]*ring-inset/);
    expect(quote()).toContain('aria-label="Replying to Willow: The user answered your questions. Second line"');
  });

  it("leaves the same room over it whatever the gap between Simple rows", () => {
    const at = (gap: RowGap) => renderToStaticMarkup(createElement(ReplyQuote, { message: target, gap, onJump: () => {} }));
    expect(at(4)).toContain("mt-2.5");
    expect(at(12)).toContain(" mt-0.5");
    expect(at(16)).toContain("-mt-0.5");
  });

  it("shows the picture it answers, and an icon for a file or a link", () => {
    expect(quote({ attachments: [{ kind: "image", path: "/data/attachments/cat.png" }] as Message["attachments"] })).toContain("<img");
    expect(quote({ attachments: [{ kind: "file", path: "/data/attachments/a.pdf", name: "a.pdf" }] as Message["attachments"] })).toContain("lucide-file");
    expect(quote({ text: "https://example.com/page" })).toContain("lucide-link");
    expect(quote()).not.toMatch(/<img|<svg/);
  });
});
