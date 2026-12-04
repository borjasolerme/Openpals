import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FilePreviewButton } from "../FilePreviewButton";
import { nextTabIndex } from "./SheetPreview";

const message = { threadId: "t", messageId: "m" };
const button = (name: string) => renderToStaticMarkup(createElement(FilePreviewButton, { path: `/files/${name}`, name, message }));

describe("FilePreviewButton", () => {
  it.each(["report.pdf", "notes.docx", "book.xlsx", "old.xls", "calc.ods"])("offers a document preview for %s", (name) => {
    const markup = button(name);
    expect(markup).toContain(`aria-label="Preview document: ${name}"`);
    expect(markup).toContain('type="button"');
  });

  it("keeps the table and page previews, and offers nothing for other files", () => {
    expect(button("data.csv")).toContain("Preview table: data.csv");
    expect(button("page.html")).toContain("Preview page: page.html");
    expect(button("notes.txt")).toBe("");
  });
});

describe("nextTabIndex", () => {
  it("moves between sheet tabs with arrows, Home and End, wrapping at the ends", () => {
    expect(nextTabIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(nextTabIndex("Home", 2, 3)).toBe(0);
    expect(nextTabIndex("End", 0, 3)).toBe(2);
    expect(nextTabIndex("a", 0, 3)).toBeNull();
  });
});
