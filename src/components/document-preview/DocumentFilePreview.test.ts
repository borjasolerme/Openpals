import { describe, expect, it } from "vitest";

import { filePreview } from "../file-preview";

const message = { threadId: "t", messageId: "m" };
const preview = (name: string) => filePreview(`/files/${name}`, name, message);

describe("which files open over the chat", () => {
  it.each(["report.pdf", "notes.docx", "book.xlsx", "old.xls", "calc.ods", "brief.md"])("opens %s as a document", (name) => {
    expect(preview(name)).toMatchObject({ opens: true, label: `Preview document: ${name}` });
  });

  it("names tables, pages, pictures and plain text for what they are, and leaves other files to download", () => {
    expect(preview("data.csv").label).toBe("Preview table: data.csv");
    expect(preview("page.html").label).toBe("Preview page: page.html");
    expect(preview("photo.JPG").label).toBe("Preview picture: photo.JPG");
    expect(preview("notes.txt").label).toBe("Preview file: notes.txt");
    expect(preview("config.json").label).toBe("Preview file: config.json");
    expect(preview("song.mp3").label).toBe("Play sound: song.mp3");
    expect(preview("tour.mp4").label).toBe("Play video: tour.mp4");
    for (const name of ["archive.zip", "deck.pptx", "photo.heic", "setup"]) expect(preview(name).opens).toBe(false);
    expect(filePreview("/files/brief.md", "brief.md").opens).toBe(false);
  });
});
