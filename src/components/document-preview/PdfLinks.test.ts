import { describe, expect, it, vi } from "vitest";

import { destinationPage, pdfLinks } from "./PdfLinks";

const rect = [0, 0, 10, 10];

describe("pdfLinks", () => {
  it("keeps web and mail links and places in the document", () => {
    expect(pdfLinks([
      { id: "a", subtype: "Link", rect, url: "https://example.com/a" },
      { id: "b", subtype: "Link", rect, url: "mailto:hi@example.com" },
      { id: "c", subtype: "Link", rect, dest: "end" },
    ])).toEqual([{ id: "a", rect, url: "https://example.com/a" }, { id: "b", rect, url: "mailto:hi@example.com" }, { id: "c", rect, dest: "end" }]);
  });

  it.each(["javascript:alert(1)", "file:///etc/passwd", "tel:123", "ftp://example.com", "openpals://pair", "not a link"])("drops %s", (url) => {
    expect(pdfLinks([{ subtype: "Link", rect, url, dest: "end" }])).toEqual([]);
  });

  it("drops notes and links without a place on the page", () => {
    expect(pdfLinks([{ subtype: "Text", rect, url: "https://example.com" }, { subtype: "Link", url: "https://example.com" }])).toEqual([]);
  });
});

describe("destinationPage", () => {
  const document = { getDestination: vi.fn(async (name: string) => name === "end" ? [{ num: 7, gen: 0 }] : null), getPageIndex: vi.fn(async () => 4) };

  it("counts pages from one, by name, reference or number", async () => {
    expect(await destinationPage(document as never, "end")).toBe(5);
    expect(await destinationPage(document as never, [{ num: 7, gen: 0 }])).toBe(5);
    expect(await destinationPage(document as never, [2])).toBe(3);
  });

  it("is nowhere for a name the document does not have", async () => {
    expect(await destinationPage(document as never, "missing")).toBeNull();
  });
});
