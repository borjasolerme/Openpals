import { useLayoutEffect, useRef, type RefObject } from "react";
import { reducedMotion } from "@/lib/reduced-motion";

export const PIN_SPRING = { duration: 200, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" } as const;

type Spot = { x: number; y: number };

const spotOf = (element: HTMLElement): Spot => ({ x: element.offsetLeft, y: element.offsetTop });

/** Where a running move has the element, on top of its place in the layout. */
function moving(element: HTMLElement): Spot {
  const { translate } = getComputedStyle(element);
  const [x = 0, y = 0] = translate && translate !== "none" ? translate.split(" ").map(Number.parseFloat) : [];
  return { x, y };
}

function slide(element: HTMLElement, from: Spot) {
  if (from.x || from.y) element.animate?.({ translate: [`${from.x}px ${from.y}px`, "0px 0px"] }, PIN_SPRING);
}

/** The list's rows and headings by id, without the pins that may be drawn in it. */
function listRows(list: HTMLElement | null): Map<string, HTMLElement> {
  const rows = new Map<string, HTMLElement>();
  for (const found of list?.querySelectorAll<HTMLElement>("[data-sidebar-item], [data-section]") ?? []) {
    if (found.closest("[data-sidebar-pins]")) continue;
    const { sidebarItem, section } = found.dataset;
    if (sidebarItem) rows.set(sidebarItem, found.parentElement ?? found);
    else rows.set(`section:${section}`, found);
  }
  return rows;
}

/** When what is pinned changes, the rows that stay in the list glide to their new places and one just unpinned fades in. */
export function useUnpinMotion(listRef: RefObject<HTMLElement | null>, pins: readonly string[]) {
  const last = useRef({ pins, tops: new Map<string, number>() });
  const measure = () => {
    const base = listRef.current?.getBoundingClientRect().top ?? 0;
    return new Map([...listRows(listRef.current)].map(([id, row]) => [id, row.getBoundingClientRect().top - base - moving(row).y]));
  };
  useLayoutEffect(() => {
    const { pins: before, tops: from } = last.current;
    const rows = listRows(listRef.current), ids = [...from.keys()];
    const changed = pins.length !== before.length || pins.some((id) => !before.includes(id));
    if (!changed && rows.size === ids.length && [...rows.keys()].every((id, index) => id === ids[index])) return;
    const tops = measure();
    if (changed && !reducedMotion()) {
      for (const [id, row] of rows) {
        const top = from.get(id);
        if (top !== undefined) slide(row, { x: 0, y: top + moving(row).y - tops.get(id)! });
        else if (before.includes(id)) row.animate?.({ opacity: [0, 1] }, PIN_SPRING);
      }
    }
    last.current = { pins, tops };
  });
  useLayoutEffect(() => {
    if (!listRef.current || typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(() => { last.current.tops = measure(); });
    resize.observe(listRef.current);
    return () => resize.disconnect();
  }, []);
}

/** Tiles glide to their new places, one that appears grows in, and what follows the pins moves with their height.
 * The children of `gridRef` carry their id in `data-pin`; `held` is the tile a drag keeps out of sight. */
export function usePinMotion({ areaRef, gridRef, followerRef, order, held }: {
  areaRef: RefObject<HTMLElement | null>;
  gridRef: RefObject<HTMLElement | null>;
  followerRef?: RefObject<HTMLElement | null>;
  order: readonly string[];
  held: string | null;
}) {
  const spots = useRef<Map<string, Spot> | null>(null);
  const height = useRef<number | null>(null);
  const tiles = () => [...(gridRef.current?.children ?? [])] as HTMLElement[];
  const remember = () => {
    spots.current = new Map(tiles().map((tile) => [tile.dataset.pin ?? "", spotOf(tile)]));
    height.current = areaRef.current?.offsetHeight ?? null;
  };
  useLayoutEffect(() => {
    const before = spots.current, tall = height.current;
    if (before && !reducedMotion()) {
      for (const tile of tiles()) {
        const id = tile.dataset.pin ?? "";
        if (id === held) continue;
        const from = before.get(id), to = spotOf(tile), now = moving(tile);
        if (from) slide(tile, { x: from.x + now.x - to.x, y: from.y + now.y - to.y });
        else tile.animate?.({ opacity: [0, 1], scale: [0.85, 1] }, PIN_SPRING);
      }
      const follower = followerRef?.current;
      if (follower && tall !== null) slide(follower, { x: 0, y: tall + moving(follower).y - (areaRef.current?.offsetHeight ?? 0) });
    }
    remember();
  }, [order.join("\0")]);
  useLayoutEffect(() => {
    if (!areaRef.current || typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(remember);
    resize.observe(areaRef.current);
    return () => resize.disconnect();
  }, []);
}
