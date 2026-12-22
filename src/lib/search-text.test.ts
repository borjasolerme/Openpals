import { describe, expect, it } from "vitest";
import { matchText, rankMatches, searchWords } from "./search-text";

const marked = (query: string, name: string, keywords?: string) => {
  const match = matchText(searchWords(query), name, keywords);
  return match && match.ranges.map(([start, end]) => name.slice(start, end));
};

describe("matchText", () => {
  it("ignores accents, case and punctuation, and marks what matched as it is written", () => {
    expect(marked("cafe", "Le Café")).toEqual(["Café"]);
    expect(marked("ÉTÉ", "ete")).toEqual(["ete"]);
    expect(marked("o'brien", "O’Brien")).toEqual(["O", "Brien"]);
    expect(marked("ﬁle", "File")).toEqual(["File"]);
  });

  it("needs every word, in any order, in the name or the keywords", () => {
    expect(marked("dark theme", "Theme: Dark")).toEqual(["Theme", "Dark"]);
    expect(marked("atlas research", "Atlas", "Research lead")).toEqual(["Atlas"]);
    expect(marked("atlas sales", "Atlas", "Research lead")).toBeNull();
  });

  it("finds text in scripts without cases or spaces", () => {
    expect(marked("報告", "週次報告")).toEqual(["報告"]);
    expect(marked("Ёлка", "ёлка")).toEqual(["ёлка"]);
  });

  it("puts the start of the name before the start of a word, then the middle of one, then a keyword", () => {
    const items = [{ name: "Reports", keywords: "atlas" }, { name: "Matlas" }, { name: "Old Atlas" }, { name: "Atlas" }];
    expect(rankMatches(items, searchWords("atlas"), (item) => item).map(({ item }) => item.name)).toEqual(["Atlas", "Old Atlas", "Matlas", "Reports"]);
  });

  it("keeps the order when nothing was typed", () => {
    expect(rankMatches([{ name: "b" }, { name: "a" }], searchWords("  … "), (item) => item).map(({ item }) => item.name)).toEqual(["b", "a"]);
  });
});
