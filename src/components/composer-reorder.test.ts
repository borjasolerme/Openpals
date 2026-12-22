import { describe, expect, it } from "vitest";
import { dropIndex, moveItem, nudgeTarget, sameNameNumbers } from "./composer-reorder";

describe("putting attachments in another order", () => {
  it("moves one item and keeps the order of the rest", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("steps with the arrows in the reading direction, jumps with Home and End, and stops at the ends", () => {
    expect(nudgeTarget(1, 3, "ArrowRight", false)).toBe(2);
    expect(nudgeTarget(1, 3, "ArrowRight", true)).toBe(0);
    expect(nudgeTarget(0, 3, "ArrowLeft", false)).toBeNull();
    expect(nudgeTarget(2, 3, "Home", false)).toBe(0);
    expect(nudgeTarget(2, 3, "End", false)).toBeNull();
    expect(nudgeTarget(1, 3, "ArrowUp", false)).toBeNull();
  });

  it("drops a dragged item past every neighbour whose middle it crossed, in either direction", () => {
    const row = [{ left: 0, width: 56 }, { left: 64, width: 220 }, { left: 292, width: 56 }];
    expect(dropIndex(row, 0, 100)).toBe(0);
    expect(dropIndex(row, 0, 160)).toBe(1);
    expect(dropIndex(row, 0, 400)).toBe(2);
    expect(dropIndex(row, 2, -200)).toBe(1);
    expect(dropIndex([...row].reverse(), 0, -200)).toBe(1);
  });

  it("numbers only the names that repeat", () => {
    expect(sameNameNumbers(["a.pdf", "b.pdf", "a.pdf"])).toEqual([1, null, 2]);
  });
});
