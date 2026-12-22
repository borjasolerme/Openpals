"use client";

import { useEffect, useState, type RefObject } from "react";

export function prefersStill(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True while the element is on screen, and never when the visitor asked for reduced motion. */
export function usePlaying(ref: RefObject<Element | null>): boolean {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || prefersStill()) return;
    const observer = new IntersectionObserver(([entry]) => setPlaying(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return playing;
}
