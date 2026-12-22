import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { reducedMotion } from "@/lib/reduced-motion";

const MOVE_MS = 200;

/** Opens and closes its content by height. Closed, the content is off the page. */
export function Collapse({ open, className, children }: { open: boolean; className?: string; children: ReactNode }) {
  const [moving, setMoving] = useState(false);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    setMoving(!reducedMotion());
  }
  useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(() => setMoving(false), MOVE_MS);
    return () => clearTimeout(timer);
  }, [moving, open]);
  return (
    <div
      inert={!open}
      className={cn(
        "grid grid-cols-1 transition-[grid-template-rows,opacity,translate] duration-base ease-sharp motion-reduce:transition-none",
        open ? "grid-rows-[1fr]" : "-translate-y-px grid-rows-[0fr] opacity-0",
      )}
    >
      <div className={cn("min-h-0", (moving || !open) && "overflow-hidden")}>
        {(open || moving) && <div className={className}>{children}</div>}
      </div>
    </div>
  );
}
