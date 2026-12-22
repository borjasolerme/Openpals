// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { REACTIONS } from "../../shared/reactions";
import { emojiPreferences, forgetEmojiPreferences, MAX_PINNED_EMOJI, quickReactions, rememberEmoji, togglePinnedEmoji } from "./emoji-preferences";

beforeEach(() => {
  localStorage.clear();
  forgetEmojiPreferences();
});

describe("quick reactions", () => {
  it("start as the six everybody knows", () => {
    expect(quickReactions(emojiPreferences())).toEqual([...REACTIONS]);
  });

  it("lead with what is pinned, then what was used, across a restart", () => {
    togglePinnedEmoji("🦊");
    rememberEmoji("🚀");
    forgetEmojiPreferences();
    const quick = quickReactions(emojiPreferences());
    expect(quick.slice(0, 3)).toEqual(["🦊", "🚀", REACTIONS[0]]);
    expect(new Set(quick).size).toBe(quick.length);
  });

  it("show what was used lately however many are pinned below the limit", () => {
    for (const emoji of ["🐶", "🐱", "🐭"]) togglePinnedEmoji(emoji);
    rememberEmoji("🚀");
    expect(quickReactions(emojiPreferences())).toContain("🚀");
  });

  it("unpin on a second tap and refuse a pin past the limit, keeping the ones there are", () => {
    togglePinnedEmoji("🦊");
    togglePinnedEmoji("🦊");
    expect(emojiPreferences().pinned).toEqual([]);
    const six = ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊"];
    expect(six).toHaveLength(MAX_PINNED_EMOJI);
    expect(six.map(togglePinnedEmoji)).toEqual(six.map(() => true));
    expect(togglePinnedEmoji("🐻")).toBe(false);
    expect(emojiPreferences().pinned).toEqual(six);
    expect(togglePinnedEmoji("🐶")).toBe(true);
    expect(togglePinnedEmoji("🐻")).toBe(true);
  });
});
