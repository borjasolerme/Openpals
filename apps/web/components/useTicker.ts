"use client";

import { useEffect, useState } from "react";

/** Counts up every `ms` while `running`, and never when the visitor asked for reduced motion. */
export function useTicker(ms: number, running = true): [number, (value: number) => void] {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!running || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setTick((value) => value + 1), ms);
    return () => window.clearInterval(id);
  }, [ms, running, tick]);
  return [tick, setTick];
}
