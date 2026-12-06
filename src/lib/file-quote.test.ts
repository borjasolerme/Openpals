import { describe, expect, it } from "vitest";

import { isCitationAttachment } from "./citations";
import { cellBox, cellRangeLabel, cellRangeText, columnLetter, fileCitation, fileQuote, FILE_QUOTE_MAX_CHARS, trimQuote } from "./file-quote";

describe("trimQuote", () => {
  it("drops trailing spaces and runs of blank lines", () => {
    expect(trimQuote("  Net revenue grew.  \n\n\n\nCrane revenue was flat. \n")).toBe("Net revenue grew.\n\nCrane revenue was flat.");
  });

  it("cuts a long selection at the limit with an ellipsis", () => {
    const quote = trimQuote("word ".repeat(600));
    expect(quote.length).toBeLessThanOrEqual(FILE_QUOTE_MAX_CHARS + 1);
    expect(quote.endsWith("…")).toBe(true);
  });

  it("never cuts an emoji in half", () => {
    const quote = trimQuote(`ab${"😀".repeat(5)}`, 5);
    expect(quote).toBe("ab😀…");
  });
});

describe("fileQuote", () => {
  it("names the file and the place before the selected text", () => {
    expect(fileQuote({ name: "harbor-report.pdf", place: "page 2", text: "Tonnage by terminal" })).toBe("harbor-report.pdf, page 2:\nTonnage by terminal");
  });

  it("names only the file when the format has no places", () => {
    expect(fileQuote({ name: "berth-agreement.docx", text: "The berth fee is 1,850 per day" })).toBe("berth-agreement.docx:\nThe berth fee is 1,850 per day");
  });

  it("quotes nothing for a blank selection", () => {
    expect(fileQuote({ name: "a.pdf", place: "page 1", text: " \n " })).toBeNull();
  });
});

describe("cell addresses", () => {
  it("letters columns the way a spreadsheet does", () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetter)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  const grid = { letters: ["A", "B", "C"], rowNumbers: [2, 3, 4] };
  const rows = [["Jan", "North", "3100"], ["Jan", "South", "3410"], ["Feb", "North", "3260"]];

  it("labels one cell by its address and a block by its corners, whichever way it was dragged", () => {
    expect(cellRangeLabel(cellBox({ row: 1, column: 2 }, { row: 1, column: 2 }), grid)).toBe("C3");
    expect(cellRangeLabel(cellBox({ row: 2, column: 2 }, { row: 0, column: 1 }), grid)).toBe("B2:C4");
  });

  it("copies a block as tab-separated lines", () => {
    expect(cellRangeText(cellBox({ row: 0, column: 1 }, { row: 1, column: 2 }), rows)).toBe("North\t3100\nSouth\t3410");
  });
});

describe("fileCitation", () => {
  it("is a quote chip the composer accepts, tied to the message that carries the file", () => {
    const quote = fileQuote({ name: "terminal-figures.xlsx", place: "cells B2:C3", text: "North\t3100\nSouth\t3410" })!;
    const citation = fileCitation({ ownerType: "bot", ownerId: "bot-1", threadId: "thread-1", messageId: "message-1" }, quote);
    expect(isCitationAttachment(citation)).toBe(true);
    expect(citation.source).toMatchObject({ ownerType: "bot", ownerId: "bot-1", threadId: "thread-1", messageId: "message-1" });
    expect(JSON.stringify(citation)).toContain("terminal-figures.xlsx, cells B2:C3");
  });

  it("stays valid for the longest selection a quote keeps", () => {
    const quote = fileQuote({ name: "long.pdf", place: "pages 1 to 9", text: "line of text\n".repeat(400) })!;
    expect(isCitationAttachment(fileCitation({ ownerType: "group", ownerId: "g", threadId: "t", messageId: "m" }, quote))).toBe(true);
  });
});
