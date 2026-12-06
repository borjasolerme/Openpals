import { describe, expect, it } from "vitest";

import { findMatches, foldForFind, locateMatch, stepMatch } from "./find-in-text";

describe("findMatches", () => {
  it("finds every place a word appears, whatever its case", () => {
    expect(findMatches("Berth fee. Late FEE. No fees waived.", "fee")).toEqual([
      { start: 6, end: 9 }, { start: 16, end: 19 }, { start: 24, end: 27 },
    ]);
  });

  it("matches across a line break or a tab where the query has a space", () => {
    expect(findMatches("crane\nrevenue and crane\trevenue", "crane revenue")).toEqual([{ start: 0, end: 13 }, { start: 18, end: 31 }]);
  });

  it("does not count overlapping matches twice", () => {
    expect(findMatches("aaaa", "aa")).toEqual([{ start: 0, end: 2 }, { start: 2, end: 4 }]);
  });

  it("finds nothing for an empty or blank query", () => {
    expect(findMatches("anything", "")).toEqual([]);
    expect(findMatches("any thing", "  ")).toEqual([]);
  });

  it("stops at the limit", () => {
    expect(findMatches("a".repeat(50), "a", 7)).toHaveLength(7);
  });

  it("keeps offsets true to the text when lower-casing would change a character's length", () => {
    const text = "İstanbul berth";
    expect(foldForFind(text)).toHaveLength(text.length);
    const [match] = findMatches(text, "berth");
    expect(text.slice(match!.start, match!.end)).toBe("berth");
  });
});

describe("stepMatch", () => {
  it("moves to the next and previous match and wraps at the ends", () => {
    expect(stepMatch(0, 3, 1)).toBe(1);
    expect(stepMatch(2, 3, 1)).toBe(0);
    expect(stepMatch(0, 3, -1)).toBe(2);
  });

  it("stays at the start when there is nothing to step through", () => {
    expect(stepMatch(4, 0, 1)).toBe(0);
  });
});

describe("locateMatch", () => {
  it("says which page holds a match and which of that page's matches it is", () => {
    const perPage = [2, 0, 3];
    expect(locateMatch(perPage, 0)).toEqual({ part: 0, local: 0 });
    expect(locateMatch(perPage, 1)).toEqual({ part: 0, local: 1 });
    expect(locateMatch(perPage, 2)).toEqual({ part: 2, local: 0 });
    expect(locateMatch(perPage, 4)).toEqual({ part: 2, local: 2 });
  });

  it("has no place for a match past the last one", () => {
    expect(locateMatch([2, 1], 3)).toBeNull();
    expect(locateMatch([], 0)).toBeNull();
  });
});
