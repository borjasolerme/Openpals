import { useEffect, useState, type RefObject } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { reducedMotion } from "@/lib/reduced-motion";

type Hidden = { above: HTMLElement[]; below: HTMLElement[] };
const NONE: Hidden = { above: [], below: [] };

/** The unread rows the list's edges cut off, in the order shown. `unread` changes whenever the rows to watch do. */
function useHiddenUnread(rootRef: RefObject<HTMLElement | null>, unread: string): Hidden {
  const [hidden, setHidden] = useState(NONE);
  useEffect(() => {
    const scroller = rootRef.current?.querySelector<HTMLElement>("[data-sidebar-scroll]");
    const rows = [...(scroller?.querySelectorAll<HTMLElement>("[data-sidebar-item][data-unread]") ?? [])].filter((row) => !row.closest("[inert]"));
    if (!scroller || !rows.length || typeof IntersectionObserver === "undefined") return setHidden(NONE);
    const sides = new Map<Element, "above" | "below" | null>();
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting, boundingClientRect: row, rootBounds } of entries) {
        sides.set(target, isIntersecting || !rootBounds ? null : row.top < rootBounds.top ? "above" : "below");
      }
      setHidden({ above: rows.filter((row) => sides.get(row) === "above"), below: rows.filter((row) => sides.get(row) === "below") });
    }, { root: scroller, threshold: 0.5 });
    for (const row of rows) observer.observe(row);
    return () => observer.disconnect();
  }, [unread]);
  return hidden;
}

/** One pill at each edge of the list with unread rows past it, and the way to the nearest. */
export function SidebarUnreadPills({ rootRef, unread, arrowOnly }: { rootRef: RefObject<HTMLElement | null>; unread: string; arrowOnly: boolean }) {
  const { above, below } = useHiddenUnread(rootRef, unread);
  return <>
    {above.length > 0 && <UnreadPill edge="top" count={above.length} nearest={above.at(-1)!} arrowOnly={arrowOnly} />}
    {below.length > 0 && <UnreadPill edge="bottom" count={below.length} nearest={below[0]!} arrowOnly={arrowOnly} />}
  </>;
}

function UnreadPill({ edge, count, nearest, arrowOnly }: { edge: "top" | "bottom"; count: number; nearest: HTMLElement; arrowOnly: boolean }) {
  const label = t(count === 1 ? "sidebar.unread.moreOne" : "sidebar.unread.moreMany", { count });
  const Arrow = edge === "top" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      data-sidebar-unread-pill={edge}
      aria-label={label}
      title={label}
      onClick={() => nearest.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "instant" : "smooth" })}
      className={cn(
        "absolute left-1/2 z-20 flex h-7 -translate-x-1/2 animate-fade-in items-center gap-0.5 whitespace-nowrap rounded-full bg-accent text-base text-accent-ink outline-offset-2 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-focus motion-reduce:animate-none touch:h-8",
        arrowOnly ? "w-7 justify-center shadow-ground touch:w-8" : "ps-1 pe-2.5 shadow-knob", edge === "top" ? "top-2" : "bottom-2",
      )}
    >
      <span className="flex size-5 shrink-0 items-center justify-center"><Arrow size={14} aria-hidden="true" /></span>
      {!arrowOnly && t("sidebar.unread.more")}
    </button>
  );
}
