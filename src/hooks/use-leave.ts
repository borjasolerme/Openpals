import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "@/lib/reduced-motion";

/** Same length as `--animate-notice-out` in styles.css. */
export const LEAVE_MS = 150;

/** Lets a toast or a banner play its exit: `leave` starts it and `onGone` runs once it is over. */
export function useLeave(onGone: () => void): { leaving: boolean; leave: () => void } {
  const [leaving, setLeaving] = useState(false);
  const latest = useRef(onGone);
  latest.current = onGone;
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => latest.current(), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  return { leaving, leave: () => { if (reducedMotion()) latest.current(); else setLeaving(true); } };
}
