import { useEffect, useRef, type RefObject } from "react";
import { reducedMotion } from "@/lib/reduced-motion";
import { sidebarItem } from "@/lib/sidebar-drag-session";

/** Keeps the open chat's row in sight when something other than the list opened it; `openSection` unfolds the section it
 * is in first. */
export function useRevealSelected(rootRef: RefObject<HTMLElement | null>, selectedId: string | null, openSection: (id: string) => void): void {
  const before = useRef<string | null>(null);
  useEffect(() => {
    const first = !before.current;
    before.current = selectedId;
    if (!selectedId) return;
    if (!first) openSection(selectedId);
    const frame = requestAnimationFrame(() => {
      const row = sidebarItem(rootRef.current, selectedId);
      if (row && row !== document.activeElement) row.scrollIntoView?.({ block: "nearest", behavior: first || reducedMotion() ? "instant" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedId]);
}
