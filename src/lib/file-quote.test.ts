import { describe, expect, it } from "vitest";

import { isCitationAttachment } from "./citations";
import { cellBox, cellRangeLabel, cellRangeText, columnLetter, commentedText, FILE_QUOTE_MAX_CHARS, fileCitation, fileQuote, isFileComment, trimQuote } from "./file-quote";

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

  it("names only the place for something without text, such as part of a picture", () => {
    expect(fileQuote({ name: "a.png", place: "point 10, 20 px", text: " \n " })).toBe("a.png, point 10, 20 px");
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
    const quote = fileQuote({ name: "terminal-figures.xlsx", place: "cells B2:C3", text: "North\t3100\nSouth\t3410" });
    const citation = fileCitation({ ownerType: "bot", ownerId: "bot-1", threadId: "thread-1", messageId: "message-1" }, quote);
    expect(isCitationAttachment(citation)).toBe(true);
    expect(citation.source).toMatchObject({ ownerType: "bot", ownerId: "bot-1", threadId: "thread-1", messageId: "message-1" });
    expect(JSON.stringify(citation)).toContain("terminal-figures.xlsx, cells B2:C3");
  });

  it("stays valid for the longest selection a quote keeps", () => {
    const quote = fileQuote({ name: "long.pdf", place: "pages 1 to 9", text: "line of text\n".repeat(400) });
    expect(isCitationAttachment(fileCitation({ ownerType: "group", ownerId: "g", threadId: "t", messageId: "m" }, quote))).toBe(true);
  });
});

describe("file comments", () => {
  const target = { ownerType: "bot", ownerId: "b", threadId: "t", messageId: "m" } as const;
  const file = { path: "/files/a.xlsx", name: "a.xlsx", place: "cells B2:C3", spot: {} };
  const citation = fileCitation(target, fileQuote({ ...file, text: "North\t3100" }), file);

  it("are the quotes of a file that carry a note, also after a draft is saved and read back", () => {
    expect(isFileComment(citation)).toBe(false);
    const comment = { ...citation, comment: "Check this" };
    expect(isFileComment(JSON.parse(JSON.stringify(comment)))).toBe(true);
    expect(isFileComment({ ...comment, file: undefined })).toBe(false);
  });

  it("find their text without the file and place in front, and none for a part without text", () => {
    expect(commentedText(citation)).toBe("North\t3100");
    expect(commentedText({ quote: "a.png, point 10, 20 px" })).toBe("");
  });
});
