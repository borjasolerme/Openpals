import { describe, expect, it } from "vitest";

import { fileExtension, fileKind, fileSizeLabel } from "./file-kind";

describe("fileKind", () => {
  it.each([
    ["Final report.pdf", "pdf"],
    ["Brief.DOCX", "document"],
    ["notes.md", "text"],
    ["q3.xlsx", "sheet"],
    ["leads.csv", "sheet"],
    ["pitch.pptx", "slides"],
    ["server.ts", "code"],
    ["backup.tar.gz", "archive"],
    ["photo.heic", "image"],
    ["clip.mov", "video"],
    ["memo.m4a", "audio"],
    ["mystery.xyz", "other"],
    ["README", "other"],
  ])("reads %s as %s", (name, kind) => expect(fileKind(name)).toBe(kind));

  it("reads only the last extension, in lower case", () => {
    expect(fileExtension("Archive.TAR.GZ")).toBe("gz");
    expect(fileExtension("no extension")).toBe("");
    expect(fileExtension("trailing.dot.")).toBe("");
  });
});

describe("fileSizeLabel", () => {
  it.each([
    [0, "0 B"],
    [1023, "1023 B"],
    [1536, "1.5 KB"],
    [2_411_724, "2.3 MB"],
    [3 * 1024 * 1024 * 1024, "3 GB"],
  ])("writes %d bytes as %s", (bytes, label) => expect(fileSizeLabel(bytes)).toBe(label));
});
