import { describe, expect, it } from "vitest";
import { autoScrollStep, pastThreshold, pinGrid, pinGridMaxWidth, pinPlaceAt, pinRowAt, pinZone, placeAt } from "./sidebar-drag";

const TILE = 92;

describe("a press", () => {
  it("stays a click up to 5px and becomes a drag at 6px", () => {
    expect(pastThreshold({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(false);
    expect(pastThreshold({ x: 0, y: 0 }, { x: 0, y: -6 })).toBe(true);
  });
});

describe("the pins' grid", () => {
  it.each([
    [1, 256, { columns: 1, width: 95 }],
    [2, 256, { columns: 2, width: 194 }],
    [3, 256, { columns: 3, width: 256 }],
    [7, 256, { columns: 3, width: 256 }],
    [3, 216, { columns: 2, width: 194 }],
    [4, 316, { columns: 3, width: 293 }],
    [4, 376, { columns: 4, width: 376 }],
    [7, 376, { columns: 4, width: 376 }],
  ])("%i tiles in %ipx", (count, width, grid) => {
    expect(pinGrid(count, width)).toEqual(grid);
  });

  it("is drawn as wide as it is computed: a whole number of columns, each up to 95px", () => {
    expect(pinGridMaxWidth(4)).toBe("min(392px, round(down, 100% + 4px, 84px) * 99 / 84 - 4px)");
  });

  const frame = { left: 12, top: 100, width: 256 };
  const place = (x: number, y: number, count: number, hole: number | null = null, rtl = false) => pinPlaceAt({ x, y }, frame, TILE, { count, hole }, rtl);

  it("comes after each tile whose middle the pointer has passed, line by line", () => {
    expect(place(50, 110, 5)).toBe(0);
    expect(place(56, 110, 5)).toBe(1);
    expect(place(260, 110, 5)).toBe(3);
    expect(place(20, 260, 5)).toBe(3);
    expect(place(260, 260, 5)).toBe(5);
    expect(place(140, 2000, 5)).toBe(4);
    expect(place(-50, 0, 5)).toBe(0);
    expect(place(140, 110, 0)).toBe(0);
  });

  it("holds the dragged tile's place until the pointer passes the middle of its neighbour", () => {
    expect(place(135, 110, 3, 0)).toBe(0);
    expect(place(145, 110, 3, 0)).toBe(1);
    expect(place(145, 110, 3, 1), "and does not swap back at once").toBe(1);
    expect(place(56, 110, 3, 1)).toBe(1);
    expect(place(50, 110, 3, 1)).toBe(0);
  });

  it("changes line in the middle of the gap between two", () => {
    expect(place(20, 100 + TILE + 5, 5)).toBe(0);
    expect(place(20, 100 + TILE + 7, 5)).toBe(3);
  });

  it("finds the drawn tiles where they are centred, in columns of 95px", () => {
    const wide = { left: 12, top: 100, width: 316 };
    const firstMiddle = 12 + (316 - 293) / 2 + 95 / 2;
    const at = (x: number) => pinPlaceAt({ x, y: 110 }, wide, TILE, { count: 4, hole: null }, false);
    expect([at(firstMiddle - 1), at(firstMiddle + 1), at(firstMiddle + 98), at(firstMiddle + 100)]).toEqual([0, 1, 1, 2]);
  });

  it("counts from the right in a right-to-left layout", () => {
    expect(place(260, 110, 3, null, true)).toBe(0);
    expect(place(20, 110, 3, null, true)).toBe(3);
  });
});

describe("a column of pins", () => {
  it("places the bot after every pin whose middle is above the pointer", () => {
    expect(pinRowAt(10, [27, 85, 143])).toBe(0);
    expect(pinRowAt(90, [27, 85, 143])).toBe(2);
    expect(pinRowAt(999, [27, 85, 143])).toBe(3);
  });
});

describe("the area that pins", () => {
  const pins = { left: 0, top: 50, width: 256, height: 100 };
  it("reads a DOMRect, whose values are getters a spread leaves behind", () => {
    const rect = Object.create({ get left() { return 12; }, get top() { return 64; }, get width() { return 255; }, get height() { return 116; } });
    expect(pinZone(rect, { fromList: true, listTop: 180 })).toEqual({ left: 12, top: 64, width: 255, height: 116 });
  });
  it("reaches 104px further for a row, and stops at the first row of the list", () => {
    expect(pinZone(pins, { fromList: true, listTop: null }).height).toBe(204);
    expect(pinZone(pins, { fromList: true, listTop: 162 }).height).toBe(112);
    expect(pinZone(pins, { fromList: true, listTop: 40 }).height).toBe(100);
    expect(pinZone(pins, { fromList: false, listTop: null }).height).toBe(100);
  });
});

describe("scrolling while dragging", () => {
  const list = { top: 100, height: 400 };
  it("speeds up towards an edge, up to 12px a frame, and stops outside the list", () => {
    expect(autoScrollStep(100, list)).toBe(-12);
    expect(autoScrollStep(139, list)).toBe(-1);
    expect(autoScrollStep(300, list)).toBe(0);
    expect(autoScrollStep(500, list)).toBe(12);
    expect(autoScrollStep(501, list)).toBe(0);
  });
});

it("places an id in an order it was in, or was not", () => {
  expect(placeAt(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
  expect(placeAt(["a", "b"], "new", 9)).toEqual(["a", "b", "new"]);
});
