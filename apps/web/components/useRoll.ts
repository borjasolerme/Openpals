"use client";

import { useEffect, useRef, useState } from "react";

const ROLL_MS = 1100;

function eased(progress: number): number {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - (2 - 2 * progress) ** 3 / 2;
}

/** A number that rolls forward to `target`, wrapping round at `wrap`, the way a clock is wound. */
export function useRoll(target: number, wrap: number): number {
  const at = useRef(target);
  const [shown, setShown] = useState(target);

  useEffect(() => {
    const from = at.current;
    const distance = (target - from + wrap) % wrap;
    if (distance === 0) return;
    const began = performance.now();
    let frame = 0;
    const roll = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - began) / ROLL_MS));
      at.current = progress === 1 ? target : (from + distance * eased(progress)) % wrap;
      setShown(at.current);
      if (progress < 1) frame = requestAnimationFrame(roll);
    };
    frame = requestAnimationFrame(roll);
    return () => cancelAnimationFrame(frame);
  }, [target, wrap]);

  return shown;
}
