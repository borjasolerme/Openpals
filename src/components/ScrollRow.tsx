import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, type ComponentProps, type RefObject } from "react";
import { useScrollEdges, type ScrollEdges } from "@/hooks/use-scroll-edges";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { reducedMotion } from "@/lib/reduced-motion";
import { RoundButton } from "./ui/RoundButton";

const PAGE_SHARE = 0.8;

/** Fades a scroller's content out over 40px at each side that hides some. */
export function scrollFade({ left, right }: ScrollEdges): string | undefined {
  if (left && right) return "[mask-image:linear-gradient(90deg,transparent,#000_40px,#000_calc(100%-40px),transparent)]";
  if (left) return "[mask-image:linear-gradient(90deg,transparent,#000_40px)]";
  if (right) return "[mask-image:linear-gradient(90deg,#000_calc(100%-40px),transparent)]";
  return undefined;
}

/** Round arrows over a scroller, shown while the pointer is on its `group/scroll` parent. The keyboard scrolls the scroller itself. */
export function ScrollArrows({ scroller, edges, step }: { scroller: RefObject<HTMLElement | null>; edges: ScrollEdges; step?: number }) {
  const move = (direction: 1 | -1) => {
    const element = scroller.current;
    element?.scrollBy({ left: direction * (step ?? element.clientWidth * PAGE_SHARE), behavior: reducedMotion() ? "auto" : "smooth" });
  };
  const arrow = "absolute top-1/2 z-20 size-7 -translate-y-1/2 opacity-0 transition-opacity group-hover/scroll:opacity-100 touch:hidden";
  return <>
    {edges.left && <RoundButton tabIndex={-1} label={t("scroll.left")} icon={<ChevronLeft size={16} />} onClick={() => move(-1)} className={cn(arrow, "left-1")} />}
    {edges.right && <RoundButton tabIndex={-1} label={t("scroll.right")} icon={<ChevronRight size={16} />} onClick={() => move(1)} className={cn(arrow, "right-1")} />}
  </>;
}

/** A row that scrolls sideways: it fades at the sides that hide more, and arrows page through it. */
export function ScrollRow({ step, className, children, ...props }: Omit<ComponentProps<"div">, "ref"> & { step?: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(scroller);
  return (
    <div className="group/scroll relative min-w-0 max-w-full">
      <div ref={scroller} className={cn("overflow-x-auto", scrollFade(edges), className)} {...props}>{children}</div>
      <ScrollArrows scroller={scroller} edges={edges} step={step} />
    </div>
  );
}
