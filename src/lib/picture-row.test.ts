import { describe, expect, it } from "vitest";
import { layoutPictures, PICTURE_GAP } from "./picture-row";

const square = { width: 1000, height: 1000 };
const wide = { width: 3000, height: 1000 };

describe("a row of pictures", () => {
  it("keeps a single picture inside 560 by 200 without growing a small one", () => {
    expect(layoutPictures([{ width: 1200, height: 900 }], 560)).toEqual({ height: 200, widths: [267], folded: 0 });
    expect(layoutPictures([{ width: 4000, height: 500 }], 560)).toEqual({ height: 70, widths: [560], folded: 0 });
    expect(layoutPictures([{ width: 40, height: 30 }], 560)).toEqual({ height: 30, widths: [40], folded: 0 });
    expect(layoutPictures([{ width: 4000, height: 500 }], 280).widths).toEqual([280]);
  });

  it("draws every picture at one height, up to 192px, when they fit", () => {
    expect(layoutPictures([square, square], 560)).toEqual({ height: 192, widths: [192, 192], folded: 0 });
    expect(layoutPictures([square, { width: 100, height: 100 }], 560)).toEqual({ height: 100, widths: [100, 100], folded: 0 });
  });

  it("makes the row lower to fit up to three", () => {
    const row = layoutPictures([square, square, wide], 560);
    expect(row.folded).toBe(0);
    expect(row.height).toBe(Math.floor((560 - 2 * PICTURE_GAP) / 5));
    expect(row.widths.reduce((total, width) => total + width, 2 * PICTURE_GAP)).toBeLessThanOrEqual(560);
  });

  it("counts what does not fit on the last tile, that one included", () => {
    expect(layoutPictures([square, square, square, square, square], 560)).toMatchObject({ widths: [182, 182, 182], folded: 3 });
    expect(layoutPictures([wide, wide, wide, wide], 500)).toMatchObject({ widths: [246, 246], folded: 3 });
    expect(layoutPictures([wide, wide], 200)).toMatchObject({ widths: [200], folded: 2 });
  });

  it("holds a 4:3 place for a picture that has not loaded", () => {
    expect(layoutPictures([null, null], 560)).toEqual({ height: 192, widths: [256, 256], folded: 0 });
  });
});
