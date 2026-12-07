import { describe, expect, it } from "vitest";

import { filePreview } from "../file-preview";
import { nextTabIndex } from "./SheetPreview";

const message = { threadId: "t", messageId: "m" };
const preview = (name: string) => filePreview(`/files/${name}`, name, message);

describe("which files open beside the chat", () => {
  it.each(["report.pdf", "notes.docx", "book.xlsx", "old.xls", "calc.ods", "brief.md"])("opens %s as a document", (name) => {
    expect(preview(name)).toMatchObject({ opens: true, label: `Preview document: ${name}` });
  });

  it("names tables, pages, pictures and plain text for what they are, and leaves other files to download", () => {
    expect(preview("data.csv").label).toBe("Preview table: data.csv");
    expect(preview("page.html").label).toBe("Preview page: page.html");
    expect(preview("photo.JPG").label).toBe("Preview picture: photo.JPG");
    expect(preview("notes.txt").label).toBe("Preview file: notes.txt");
    expect(preview("config.json").label).toBe("Preview file: config.json");
    for (const name of ["archive.zip", "deck.pptx", "photo.heic", "song.mp3", "setup"]) expect(preview(name).opens).toBe(false);
    expect(filePreview("/files/brief.md", "brief.md").opens).toBe(false);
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
