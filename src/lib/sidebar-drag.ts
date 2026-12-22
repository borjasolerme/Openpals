export interface Point { x: number; y: number }
export interface Box { left: number; top: number; width: number; height: number }

/** How far the pointer moves before a press becomes a drag. */
const DRAG_THRESHOLD = 6;
export const LONG_PRESS_MS = 300;

const TILE_MIN = 80;
const TILE_MAX = 95;
const TILE_GAP = 4;
const TILE_ROW_GAP = 12;
/** How far under the pins a row still pins. */
const PIN_REACH = 104;

const SCROLL_ZONE = 40;
const SCROLL_STEP = 12;

export const pastThreshold = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_THRESHOLD;

export const contains = (box: Box, { x, y }: Point): boolean =>
  x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;

/** `ids` with `id` at `index`, whether or not it was there. */
export function placeAt(ids: readonly string[], id: string, index: number): string[] {
  const order = ids.filter((other) => other !== id);
  order.splice(Math.max(0, Math.min(index, order.length)), 0, id);
  return order;
}

/** The pins' grid for `count` tiles in `width` pixels: its columns, and its own width, which leaves few tiles centred. */
export function pinGrid(count: number, width: number): { columns: number; width: number } {
  const fit = Math.max(1, Math.floor((width + TILE_GAP) / (TILE_MIN + TILE_GAP)));
  const columns = Math.max(1, Math.min(fit, count));
  return { columns, width: Math.min(width, columns * (TILE_MAX + TILE_GAP) - TILE_GAP) };
}

/** The width of `pinGrid` as CSS, for a grid that fills its parent. */
export function pinGridMaxWidth(count: number): string {
  const widest = TILE_MAX + TILE_GAP, narrowest = TILE_MIN + TILE_GAP;
  return `min(${count * widest - TILE_GAP}px, round(down, 100% + ${TILE_GAP}px, ${narrowest}px) * ${widest} / ${narrowest} - ${TILE_GAP}px)`;
}

/** The place in the grid: after every other tile on the lines above, and every one on the pointer's line whose middle it
 * has passed. Tiles are computed, not measured, so those on the move never change the answer. `frame` is as wide as the
 * grid's parent and starts at its first line; `count` tiles are drawn, `hole` being the dragged one's place among them. */
export function pinPlaceAt(point: Point, frame: Pick<Box, "left" | "top" | "width">, tileHeight: number, { count, hole }: { count: number; hole: number | null }, rtl: boolean): number {
  const { columns, width } = pinGrid(count, frame.width);
  const inset = (frame.width - width) / 2;
  const x = rtl ? frame.left + frame.width - inset - point.x : point.x - frame.left - inset;
  const clamp = (value: number, most: number) => Math.max(0, Math.min(most, value));
  const row = clamp(Math.floor((point.y - frame.top + TILE_ROW_GAP / 2) / (tileHeight + TILE_ROW_GAP)), Math.ceil(count / columns) - 1);
  const passed = clamp(Math.ceil((x + TILE_GAP / 2) / ((width + TILE_GAP) / columns) - 0.5), columns);
  const before = Math.min(row * columns + passed, count);
  return hole !== null && hole < before ? before - 1 : before;
}

/** The place in a single column: after every item whose middle, measured when the drag began, is above the pointer. */
export function pinRowAt(y: number, middles: readonly number[]): number {
  return middles.filter((middle) => middle < y).length;
}

/** The area where a drop pins. A row reaches further under the pins than they go, though never past the first row of the list. */
export function pinZone(pins: Box, { fromList, listTop }: { fromList: boolean; listTop: number | null }): Box {
  const bottom = pins.top + pins.height;
  const reach = fromList ? Math.max(bottom, Math.min(bottom + PIN_REACH, listTop ?? Infinity)) : bottom;
  return { left: pins.left, top: pins.top, width: pins.width, height: reach - pins.top };
}

/** How far the list scrolls this frame with the pointer near one of its edges. */
export function autoScrollStep(y: number, list: Pick<Box, "top" | "height">): number {
  const bottom = list.top + list.height;
  if (y < list.top || y > bottom) return 0;
  const depth = (distance: number) => Math.ceil((1 - distance / SCROLL_ZONE) * SCROLL_STEP);
  if (y - list.top < SCROLL_ZONE) return -depth(y - list.top);
  return bottom - y < SCROLL_ZONE ? depth(bottom - y) : 0;
}
