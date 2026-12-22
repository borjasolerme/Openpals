import assert from "node:assert/strict";
import { test } from "node:test";
import { popoverBounds, TODAY_WIDTH, trayTitle } from "./today-popover.mjs";

const workArea = { x: 0, y: 25, width: 1440, height: 875 };

test("the window opens centred under the menu bar icon", () => {
  assert.deepEqual(popoverBounds({ x: 1000, y: 0, width: 24, height: 24 }, workArea, 300), { x: 1012 - TODAY_WIDTH / 2, y: 28, width: TODAY_WIDTH, height: 300 });
});

test("it stays on screen near the edge and within its height limits", () => {
  const right = popoverBounds({ x: 1420, y: 0, width: 24, height: 24 }, workArea, 2000);
  assert.equal(right.x, 1440 - TODAY_WIDTH);
  assert.equal(right.height, 640);
  assert.equal(popoverBounds({ x: 10, y: 0, width: 24, height: 24 }, workArea, 10).x, 0);
  assert.equal(popoverBounds({ x: 10, y: 0, width: 24, height: 24 }, workArea, 10).height, 80);
});

test("the icon shows how many conversations wait", () => {
  assert.equal(trayTitle(0), "");
  assert.equal(trayTitle(2), "2");
});
