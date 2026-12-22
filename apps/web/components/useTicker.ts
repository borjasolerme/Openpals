"use client";

import { useEffect, useState } from "react";
import { prefersStill } from "./usePlaying";

/** Counts up every `ms`, or after `ms(tick)` each time, while `running`, and never when the visitor asked for reduced motion. */
export function useTicker(ms: number | ((tick: number) => number), running = true): [number, (value: number) => void] {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!running || prefersStill()) return;
    const id = window.setTimeout(() => setTick(tick + 1), typeof ms === "number" ? ms : ms(tick));
    return () => window.clearTimeout(id);
  }, [ms, running, tick]);
  return [tick, setTick];
}
