import { describe, expect, it } from "vitest";
import { isSingleEmoji } from "../../shared/reactions";
import { emojiCatalog, searchEmoji } from "./emoji-catalog";

describe("the emoji catalog", () => {
  const groups = emojiCatalog("en");

  it("holds only emoji the server accepts as a reaction, each once", () => {
    const all = groups.flatMap((group) => group.entries.map((entry) => entry.emoji));
    expect(all.filter((emoji) => !isSingleEmoji(emoji))).toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("finds by the start of any word, and flags by country", () => {
    expect(searchEmoji(groups, "fox").map((entry) => entry.emoji)).toContain("🦊");
    expect(searchEmoji(groups, "spain").map((entry) => entry.emoji)).toContain("🇪🇸");
    expect(searchEmoji(groups, "zzzz")).toEqual([]);
  });
});
