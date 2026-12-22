import { describe, expect, it } from "vitest";
import { pngScale, svgSize } from "./svg-png";

describe("a diagram saved as a picture", () => {
  it("takes its size from the viewBox, whatever width the page gives it", () => {
    expect(svgSize('<svg width="100%" viewBox="-8 -8 412.5 230">')).toEqual({ width: 412.5, height: 230 });
    expect(svgSize('<svg viewBox="0,0,100,50">')).toEqual({ width: 100, height: 50 });
    expect(svgSize("<svg>")).toEqual({ width: 800, height: 600 });
    expect(svgSize('<svg viewBox="0 0 0 0">')).toEqual({ width: 800, height: 600 });
  });

  it("is drawn at twice its size or the screen's own density, within what a canvas can hold", () => {
    expect(pngScale({ width: 400, height: 300 }, 1)).toBe(2);
    expect(pngScale({ width: 400, height: 300 }, 3)).toBe(3);
    expect(pngScale({ width: 16_384, height: 300 }, 1)).toBe(0.5);
  });
});
