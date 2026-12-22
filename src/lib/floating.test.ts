import { describe, expect, it } from "vitest";
import { placeFloating } from "./floating";

const viewport = { width: 1000, height: 600 };
const anchor = { left: 400, right: 500, top: 300, bottom: 330 };
const floating = { width: 200, height: 100 };

describe("placeFloating", () => {
  it("keeps the gap and the alignment on the side asked for", () => {
    expect(placeFloating(anchor, floating, viewport, { side: "bottom", gap: 4 })).toMatchObject({ left: 400, top: 334, side: "bottom" });
    expect(placeFloating(anchor, floating, viewport, { side: "top", align: "center", gap: 8 })).toMatchObject({ left: 350, top: 192, side: "top" });
    expect(placeFloating(anchor, floating, viewport, { side: "right", gap: 10 })).toMatchObject({ left: 510, top: 300, side: "right" });
  });

  it("mirrors start and end in a right-to-left page", () => {
    expect(placeFloating(anchor, floating, viewport, { side: "bottom", gap: 4, rtl: true }).left).toBe(300);
    expect(placeFloating(anchor, floating, viewport, { side: "bottom", align: "end", gap: 4, rtl: true }).left).toBe(400);
  });

  it("turns to the other side for room, and to the roomier one when neither fits", () => {
    expect(placeFloating({ ...anchor, top: 540, bottom: 570 }, floating, viewport, { side: "bottom", gap: 4 })).toMatchObject({ top: 436, side: "top" });
    const tall = { width: 200, height: 580 };
    expect(placeFloating({ ...anchor, top: 100, bottom: 130 }, tall, viewport, { side: "top", gap: 4 })).toMatchObject({ side: "bottom", room: 458 });
  });

  it("stays inside the window", () => {
    expect(placeFloating({ ...anchor, left: 950, right: 990 }, floating, viewport, { side: "bottom", gap: 4 }).left).toBe(792);
    expect(placeFloating({ ...anchor, left: 0, right: 10 }, floating, viewport, { side: "bottom", align: "center", gap: 4 }).left).toBe(8);
  });
});
