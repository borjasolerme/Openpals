export type Side = "top" | "bottom" | "left" | "right";
export type Align = "start" | "center" | "end";
export type Box = { left: number; right: number; top: number; bottom: number };
export type Size = { width: number; height: number };

export interface Placement {
  left: number;
  top: number;
  /** Where it landed; goes on the element as `data-side`, so it opens away from what it belongs to. */
  side: Side;
  /** The free height or width on that side. */
  room: number;
}

/** The free strip between anything that floats and the window's edge. */
export const EDGE_MARGIN = 8;

const OPPOSITE: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/** Puts `floating` on one side of `anchor`, on the other side when only that one has room, and always inside the window. */
export function placeFloating(anchor: Box, floating: Size, viewport: Size, options: {
  side: Side;
  align?: Align;
  gap: number;
  rtl?: boolean;
}): Placement {
  const { align = "start", gap, rtl = false } = options;
  const room = {
    top: anchor.top - gap - EDGE_MARGIN,
    bottom: viewport.height - EDGE_MARGIN - anchor.bottom - gap,
    left: anchor.left - gap - EDGE_MARGIN,
    right: viewport.width - EDGE_MARGIN - anchor.right - gap,
  } satisfies Record<Side, number>;
  const stacked = options.side === "top" || options.side === "bottom";
  const needed = stacked ? floating.height : floating.width;
  const other = OPPOSITE[options.side];
  const side = room[options.side] >= needed || room[options.side] >= room[other] ? options.side : other;

  const along = (start: number, end: number, size: number, fromEnd: boolean) =>
    align === "center" ? (start + end - size) / 2 : fromEnd ? end - size : start;
  const left = stacked ? along(anchor.left, anchor.right, floating.width, (align === "end") !== rtl)
    : side === "left" ? anchor.left - gap - floating.width : anchor.right + gap;
  const top = !stacked ? along(anchor.top, anchor.bottom, floating.height, align === "end")
    : side === "top" ? anchor.top - gap - floating.height : anchor.bottom + gap;
  const inside = (value: number, size: number, limit: number) =>
    Math.max(EDGE_MARGIN, Math.min(value, limit - size - EDGE_MARGIN));
  return { left: inside(left, floating.width, viewport.width), top: inside(top, floating.height, viewport.height), side, room: room[side] };
}

export function isRtl(element: Element | null): boolean {
  return typeof getComputedStyle === "function" && element ? getComputedStyle(element).direction === "rtl" : false;
}

export const viewportSize = (): Size => ({ width: window.innerWidth, height: window.innerHeight });
