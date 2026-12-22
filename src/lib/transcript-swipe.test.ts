import { describe, expect, it } from "vitest";
import { coasting, swipeKind, swipePull, swipeReplies } from "./transcript-swipe";

describe("swiping the transcript sideways", () => {
  it("waits for a clear movement and leaves a vertical one to the scroll", () => {
    expect(swipeKind(4, 2)).toBeNull();
    expect(swipeKind(5, 9)).toBe("scroll");
    expect(swipeKind(7, 7)).toBe("scroll");
    expect(swipeKind(9, 3)).toBe("peek");
    expect(swipeKind(-9, 3)).toBe("reply");
  });

  it("follows the hand to the times and stops there", () => {
    expect(swipePull("peek", 41)).toEqual({ offset: 41, progress: 0.5 });
    expect(swipePull("peek", 400)).toEqual({ offset: 82, progress: 1 });
    expect(swipePull("peek", -20)).toEqual({ offset: 0, progress: 0 });
  });

  it("arms a reply at 56px and resists past it", () => {
    expect(swipePull("reply", 6).progress).toBe(0);
    expect(swipePull("reply", 56)).toEqual({ offset: 56, progress: 1 });
    expect(swipePull("reply", 81).offset).toBe(66);
    expect(swipePull("reply", 900).offset).toBe(76);
    expect([swipeReplies(55), swipeReplies(56)]).toEqual([false, true]);
  });

  it("knows a trackpad coasting from a hand still moving", () => {
    expect(coasting([100, 92, 85, 78, 72])).toBe(true);
    expect(coasting([-100, -92, -85, -78, -72])).toBe(true);
    expect(coasting([100, 92, 85, 78])).toBe(false);
    expect(coasting([10, 14, 12, 15, 11])).toBe(false);
  });
});
