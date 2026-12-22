import { describe, expect, it } from "vitest";
import type { LibraryItem } from "../../shared/library";
import { libraryFilters, libraryKind, libraryPeriods, matchingLibrary } from "./library";

const now = new Date(2026, 5, 15, 12).getTime();
const day = 86_400_000;
const made = (name: string, at: number, extra: Partial<LibraryItem> = {}): LibraryItem => ({ key: name, kind: "file", name, path: `/w/${name}`, at, threadId: "t", messageId: "m", ...extra });
const items = [made("Chart.png", now), made("plan.md", now - day), made("March plan.xlsx", now - 30 * day), made("Tracker", now - 2 * day, { kind: "app", path: undefined })];

describe("the library", () => {
  it("tells pictures, documents and apps apart, and offers only the filters that divide what is there", () => {
    expect(items.map(libraryKind)).toEqual(["media", "file", "file", "app"]);
    expect(libraryFilters(items)).toEqual(["all", "media", "file", "app"]);
    expect(libraryFilters([items[1]!, items[2]!])).toEqual([]);
    expect(libraryFilters([{ ...items[1]!, starred: true }, items[2]!])).toEqual(["all", "starred", "file"]);
  });

  it("searches names inside the chosen filter", () => {
    expect(matchingLibrary(items, "all", " PLAN ").map((item) => item.name)).toEqual(["plan.md", "March plan.xlsx"]);
    expect(matchingLibrary(items, "app", "plan")).toEqual([]);
  });

  it("groups by when it was made, what is starred first and only there", () => {
    const starred = items.map((item) => (item.name === "March plan.xlsx" ? { ...item, starred: true as const } : item));
    expect(libraryPeriods(starred, now).map((group) => [group.period, group.items.length])).toEqual([["starred", 1], ["today", 1], ["week", 2]]);
    expect(libraryPeriods(items, now).map((group) => group.period)).toEqual(["today", "week", "older"]);
  });
});
