import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FileCard, fileCardDetail } from "./FileCard";

const message = { threadId: "thread-1", messageId: "message-1" };
const card = (name: string, extra: { private?: boolean; linked?: boolean; message?: typeof message | null } = {}) =>
  renderToStaticMarkup(createElement(FileCard, {
    file: { path: `/workspace/${name}`, name, private: extra.private ?? true },
    linked: extra.linked,
    ...(extra.message === null ? {} : { message }),
  }));

describe("fileCardDetail", () => {
  it("names the kind, then the format when the kind does not say it, then the size once known", () => {
    expect(fileCardDetail("Final report.pdf")).toBe("PDF");
    expect(fileCardDetail("Final report.pdf", 2_411_724)).toBe("PDF · 2.3 MB");
    expect(fileCardDetail("q3.xlsx", 49_152)).toBe("Spreadsheet · XLSX · 48 KB");
    expect(fileCardDetail("leads.csv")).toBe("Spreadsheet · CSV");
    expect(fileCardDetail("README")).toBe("File");
  });
});

describe("FileCard", () => {
  it("draws a card with the kind's thumbnail, the name and a save action", () => {
    const html = card("Final report.pdf");
    expect(html).toContain('data-file-card="pdf"');
    expect(html).toContain("chat-card");
    expect(html).toContain('data-file-kind="pdf"');
    expect(html).toContain("text-danger");
    expect(html).toContain("Final report.pdf");
  });

  it("keeps its buttons out of sight in Simple mode until the pointer or the keyboard is on it", () => {
    const html = card("brief.md");
    expect(html).toContain("rounded-file");
    expect(html).not.toContain("lucide-eye");
    expect(html).toMatch(/<span class="[^"]*group-hover\/file:opacity-100 focus-within:opacity-100 touch:opacity-100 opacity-0/);
  });

  it.each([
    ["q3.xlsx", "sheet", "text-success"],
    ["pitch.pptx", "slides", "text-warning"],
    ["brief.docx", "document", "text-accent"],
    ["backup.zip", "archive", "text-ink-tertiary"],
  ])("gives %s the %s stripe", (name, kind, stripe) => {
    const html = card(name);
    expect(html).toContain(`data-file-kind="${kind}"`);
    expect(html).toContain(stripe);
  });

  it("opens a file the viewer can show from the card itself, and saves only from its own download button", () => {
    for (const [name, label] of [
      ["brief.md", "Preview document: brief.md"], ["Final report.pdf", "Preview document: Final report.pdf"],
      ["leads.csv", "Preview table: leads.csv"], ["report.html", "Preview page: report.html"],
      ["photo.png", "Preview picture: photo.png"], ["notes.txt", "Preview file: notes.txt"],
    ]) {
      const html = card(name);
      expect(html.match(/<button/g)).toHaveLength(2);
      expect(html).toContain(`aria-label="${label}"`);
      expect(html.match(new RegExp(`aria-label="Save a copy of ${name}"`, "g"))).toHaveLength(1);
    }
  });

  it("saves a file the viewer can't show from the card, with no second button", () => {
    const html = card("backup.zip");
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Save a copy of backup.zip"');
    expect(html).not.toContain("Preview");
  });

  it("stays inert without a message, and for a file that was neither attached nor linked", () => {
    for (const html of [card("Final report.pdf", { message: null }), card("Final report.pdf", { private: false })]) {
      expect(html).toContain("Final report.pdf");
      expect(html).toContain("Unavailable");
      expect(html).not.toContain("<button");
    }
    expect(card("Final report.pdf", { private: false, linked: true })).toContain("Save a copy of Final report.pdf");
  });
});
