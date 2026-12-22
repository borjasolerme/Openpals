import { describe, expect, it } from "vitest";
import { detectObject } from "./detect-object";

const WIDTH = 40, HEIGHT = 20;
/** A dark square of `size` at 10,5 on white. */
function picture(size: number) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
  for (let y = 5; y < 5 + size; y += 1) for (let x = 10; x < 10 + size; x += 1) data.set([20 + (x % 3), 20, 60, 255], (y * WIDTH + x) * 4);
  return { width: WIDTH, height: HEIGHT, data };
}

describe("detectObject", () => {
  it("boxes the patch of one colour under the point, small changes of shade included", () => {
    expect(detectObject(picture(8), { x: 12, y: 7 })).toEqual({ left: 10, top: 5, width: 8, height: 8 });
  });

  it("finds nothing in the background, in a speck or outside the picture", () => {
    expect(detectObject(picture(8), { x: 0, y: 0 })).toBeNull();
    expect(detectObject(picture(1), { x: 10, y: 5 })).toBeNull();
    expect(detectObject(picture(8), { x: -1, y: 5 })).toBeNull();
  });
});
