import { useLayoutEffect, useState } from "react";
import { reducedMotion } from "@/lib/reduced-motion";

/** Keeps something drawn for `ms` after `open` turns false, so it can leave with a motion. */
export function useExit(open: boolean, ms: number): { shown: boolean; leaving: boolean } {
  const [mounted, setMounted] = useState(open);
  useLayoutEffect(() => {
    if (open) return setMounted(true);
    if (!mounted) return;
    const timer = setTimeout(() => setMounted(false), reducedMotion() ? 0 : ms);
    return () => clearTimeout(timer);
  }, [open, mounted, ms]);
  return { shown: open || mounted, leaving: !open && mounted };
}
