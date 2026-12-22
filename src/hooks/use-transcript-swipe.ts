import { useEffect, useRef, type RefObject } from "react";
import { MESSAGE_ROW } from "@/components/message-action";
import { isRtl } from "@/lib/floating";
import { reducedMotion } from "@/lib/reduced-motion";
import { coasting, SWIPE_SETTLE_MS, swipeKind, swipePull, swipeReplies, WHEEL_IDLE_MS, type SwipeKind } from "@/lib/transcript-swipe";

/** Something between `target` and `scroller` that takes a sideways movement itself: a wide table, code, a slider. */
function takesSideways(target: EventTarget | null, scroller: Element): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, textarea, select, [role=slider], [contenteditable=true]")) return true;
  for (let node: Element | null = target; node && node !== scroller; node = node.parentElement) {
    if (node.scrollWidth - node.clientWidth > 1 && ["auto", "scroll"].includes(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

interface Swipe {
  kind: SwipeKind;
  /** What moves: the scroller for a peek, the message's row for a reply. */
  element: HTMLElement;
  messageId?: string;
  distance: number;
}

/** Swiping the transcript sideways with a trackpad or a finger: one way shows every row's time, the other replies. */
export function useTranscriptSwipe(scrollRef: RefObject<HTMLElement | null>, onReply: (messageId: string) => void): void {
  const reply = useRef(onReply);
  reply.current = onReply;

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let swipe: Swipe | null = null;
    let settling: { element: HTMLElement; timer: ReturnType<typeof setTimeout> } | null = null;
    const towardsPeek = isRtl(scroller) ? -1 : 1;

    const draw = ({ kind, element, distance }: Swipe) => {
      const { offset, progress } = swipePull(kind, distance);
      element.style.setProperty("--swipe", `${offset * towardsPeek * (kind === "peek" ? -1 : 1)}px`);
      element.style.setProperty("--swipe-progress", String(progress));
    };
    const rest = () => {
      if (!settling) return;
      clearTimeout(settling.timer);
      const { element } = settling;
      settling = null;
      element.removeAttribute("data-swipe");
      element.removeAttribute("data-swipe-settling");
      element.style.removeProperty("--swipe");
      element.style.removeProperty("--swipe-progress");
    };
    const begin = (kind: SwipeKind, target: EventTarget | null): boolean => {
      rest();
      const row = kind === "reply" && target instanceof Element ? target.closest<HTMLElement>(`[${MESSAGE_ROW}]`) : null;
      const messageId = row?.closest<HTMLElement>("[data-mid]")?.dataset.mid;
      if (kind === "reply" && (!row || !messageId || messageId.startsWith("live:") || messageId.startsWith("optimistic-"))) return false;
      swipe = { kind, element: row ?? scroller, messageId, distance: 0 };
      swipe.element.setAttribute("data-swipe", kind);
      return true;
    };
    const pull = (distance: number) => {
      if (!swipe) return;
      swipe.distance = Math.max(0, distance);
      draw(swipe);
    };
    const release = (cancelled = false) => {
      if (!swipe) return;
      const { kind, element, messageId, distance } = swipe;
      swipe = null;
      element.setAttribute("data-swipe-settling", "");
      element.style.setProperty("--swipe", "0px");
      element.style.setProperty("--swipe-progress", "0");
      settling = { element, timer: setTimeout(rest, reducedMotion() ? 0 : SWIPE_SETTLE_MS) };
      if (kind === "reply" && messageId && !cancelled && swipeReplies(distance)) reply.current(messageId);
    };

    let wheel = { x: 0, y: 0, steps: [] as number[], ours: null as boolean | null };
    let idle: ReturnType<typeof setTimeout> | undefined;
    const wheelOver = () => {
      release();
      wheel = { x: 0, y: 0, steps: [], ours: null };
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey) return;
      clearTimeout(idle);
      idle = setTimeout(wheelOver, WHEEL_IDLE_MS);
      if (wheel.ours === false) return;
      wheel.x += event.deltaX * towardsPeek;
      wheel.y += event.deltaY;
      if (wheel.ours === null) {
        const kind = swipeKind(wheel.x, wheel.y);
        if (kind === null) return;
        wheel.ours = kind !== "scroll" && !takesSideways(event.target, scroller) && begin(kind, event.target);
        if (!wheel.ours) return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (!swipe) return;
      wheel.steps.push(event.deltaX);
      if (coasting(wheel.steps)) return release();
      pull(swipe.kind === "peek" ? wheel.x : -wheel.x);
    };

    let touch: { id: number; x: number; y: number; ours: boolean | null } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        touch = null;
        return release(true);
      }
      const { identifier, clientX, clientY } = event.touches[0]!;
      touch = { id: identifier, x: clientX, y: clientY, ours: null };
    };
    const onTouchMove = (event: TouchEvent) => {
      const finger = touch && [...event.touches].find((one) => one.identifier === touch!.id);
      if (!touch || !finger || touch.ours === false) return;
      const toPeek = (touch.x - finger.clientX) * towardsPeek;
      if (touch.ours === null) {
        const kind = swipeKind(toPeek, finger.clientY - touch.y);
        if (kind === null) return;
        touch.ours = kind !== "scroll" && event.cancelable && !takesSideways(event.target, scroller) && begin(kind, event.target);
        if (!touch.ours) return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (swipe) pull(swipe.kind === "peek" ? toPeek : -toPeek);
    };
    const onTouchEnd = () => { touch = null; release(); };
    const onTouchCancel = () => { touch = null; release(true); };

    scroller.addEventListener("wheel", onWheel, { passive: false });
    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchmove", onTouchMove, { passive: false });
    scroller.addEventListener("touchend", onTouchEnd);
    scroller.addEventListener("touchcancel", onTouchCancel);
    return () => {
      clearTimeout(idle);
      release(true);
      rest();
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchmove", onTouchMove);
      scroller.removeEventListener("touchend", onTouchEnd);
      scroller.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [scrollRef]);
}
