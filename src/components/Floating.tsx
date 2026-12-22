import { useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePopoverDismiss } from "@/hooks/use-popover-dismiss";
import { cn } from "@/lib/cn";
import { isRtl, placeFloating, viewportSize, type Box } from "@/lib/floating";

/** A layer over the page beside `anchor`. It closes on Escape, a press or a scroll outside it and a window resize, and
 * hands focus back to where it was. */
export function Floating({ anchor, gap = 4, onClose, className, children, ...props }: Omit<HTMLAttributes<HTMLDivElement>, "style"> & {
  anchor: Box;
  gap?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  usePopoverDismiss(true, box, onClose);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const place = () => {
      const spot = placeFloating(anchor, { width: element.offsetWidth, height: element.offsetHeight }, viewportSize(), { side: "bottom", gap, rtl: isRtl(element) });
      element.style.left = `${spot.left}px`;
      element.style.top = `${spot.top}px`;
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(place);
    resize.observe(element);
    return () => resize.disconnect();
  }, [anchor, gap]);

  useLayoutEffect(() => {
    const element = box.current;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const leave = (event: Event) => {
      if (!(event.target instanceof Node && element?.contains(event.target))) close.current();
    };
    window.addEventListener("wheel", leave, { passive: true });
    window.addEventListener("touchmove", leave, { passive: true });
    window.addEventListener("resize", leave);
    return () => {
      window.removeEventListener("wheel", leave);
      window.removeEventListener("touchmove", leave);
      window.removeEventListener("resize", leave);
      if (document.activeElement === document.body || element?.contains(document.activeElement)) before?.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(<div ref={box} className={cn("fixed left-0 top-0 z-50", className)} {...props}>{children}</div>, document.body);
}
