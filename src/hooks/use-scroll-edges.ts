import { useEffect, useState, type RefObject } from "react";

/** Which sides of a sideways scroller hide content. */
export interface ScrollEdges { left: boolean; right: boolean }

const NO_EDGES: ScrollEdges = { left: false, right: false };
const EDGE_SLACK_PX = 1;

export function scrollEdges({ scrollLeft, scrollWidth, clientWidth }: Pick<HTMLElement, "scrollLeft" | "scrollWidth" | "clientWidth">, rtl = false): ScrollEdges {
  const hidden = scrollWidth - clientWidth;
  const left = rtl ? hidden + scrollLeft : scrollLeft;
  return { left: left > EDGE_SLACK_PX, right: hidden - left > EDGE_SLACK_PX };
}

export function useScrollEdges(ref: RefObject<HTMLElement | null>): ScrollEdges {
  const [edges, setEdges] = useState(NO_EDGES);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const next = scrollEdges(element, getComputedStyle(element).direction === "rtl");
      setEdges((last) => last.left === next.left && last.right === next.right ? last : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, [ref]);
  return edges;
}
