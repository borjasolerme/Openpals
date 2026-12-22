import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

const DRAG_START_PX = 6;

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

/** Where Alt with an arrow, Home or End takes the item at `index`, or null when it stays. */
export function nudgeTarget(index: number, count: number, key: string, rtl: boolean): number | null {
  const step = rtl ? -1 : 1;
  const to = key === "ArrowLeft" ? index - step
    : key === "ArrowRight" ? index + step
      : key === "Home" ? 0
        : key === "End" ? count - 1
          : index;
  return to === index || to < 0 || to >= count ? null : to;
}

/** 1, 2, 3… for each name that appears more than once, null for the rest. */
export function sameNameNumbers(names: readonly string[]): (number | null)[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    if (names.indexOf(name) === names.lastIndexOf(name)) return null;
    const number = (seen.get(name) ?? 0) + 1;
    seen.set(name, number);
    return number;
  });
}

interface Span { left: number; width: number }

/** The place the item at `from` would take, dragged `dx` sideways over its neighbours. */
export function dropIndex(spans: readonly Span[], from: number, dx: number): number {
  const centre = (span: Span) => span.left + span.width / 2;
  const at = centre(spans[from]!) + dx;
  const moved = spans.filter((_, index) => index !== from);
  const rtl = spans.length > 1 && spans[0]!.left > spans[spans.length - 1]!.left;
  return moved.filter((span) => (rtl ? centre(span) > at : centre(span) < at)).length;
}

interface Drag { from: number; to: number; dx: number; step: number }

/** Puts a row of items in another order, by dragging one sideways or with Alt and the arrow keys. */
export function useReorder(count: number, onMove: (from: number, to: number) => void) {
  const listRef = useRef<HTMLUListElement>(null);
  const press = useRef<{ pointerId: number; from: number; x: number; spans: Span[]; count: number } | null>(null);
  const dragged = useRef(false);
  const refocus = useRef<HTMLElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  useLayoutEffect(() => {
    const target = refocus.current;
    refocus.current = null;
    if (target?.isConnected && document.activeElement !== target) target.focus();
  });

  const end = (event: PointerEvent, commit: boolean) => {
    if (press.current?.pointerId !== event.pointerId) return;
    const sameItems = press.current.count === count;
    press.current = null;
    setDrag(null);
    if (commit && sameItems && drag && drag.from !== drag.to) onMove(drag.from, drag.to);
  };

  const itemProps = (index: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      dragged.current = false;
      if (event.button !== 0 || event.pointerType === "touch" || count < 2 || !listRef.current) return;
      if (event.target instanceof Element && event.target.closest("[data-no-drag]")) return;
      const spans = [...listRef.current.children].map((child) => child.getBoundingClientRect());
      press.current = { pointerId: event.pointerId, from: index, x: event.clientX, spans, count };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const start = press.current;
      if (!start || start.pointerId !== event.pointerId) return;
      const dx = event.clientX - start.x;
      if (!dragged.current) {
        if (Math.abs(dx) < DRAG_START_PX) return;
        dragged.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      const [first, second] = start.spans;
      const width = start.spans[start.from]!.width;
      const gap = first && second ? Math.abs(second.left - first.left) - (second.left > first.left ? first.width : second.width) : 0;
      const direction = first && second && second.left < first.left ? -1 : 1;
      setDrag({ from: start.from, to: dropIndex(start.spans, start.from, dx), dx, step: direction * (width + gap) });
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => end(event, true),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => end(event, false),
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!dragged.current) return;
      dragged.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const to = nudgeTarget(index, count, event.key, getComputedStyle(event.currentTarget).direction === "rtl");
      if (to === null) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.target instanceof HTMLElement) refocus.current = event.target;
      onMove(index, to);
    },
  });

  const itemStyle = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (index === drag.from) return { transform: `translateX(${drag.dx}px)` };
    const passed = drag.from < index && index <= drag.to ? -1 : drag.to <= index && index < drag.from ? 1 : 0;
    return { transform: `translateX(${passed * drag.step}px)` };
  };

  return { listRef, dragging: drag?.from ?? null, itemProps, itemStyle };
}
