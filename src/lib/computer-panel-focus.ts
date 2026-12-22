import { useEffect, useRef, type RefObject } from "react";

export type ComputerPanelOpen = {
  botId: string;
  /** The activation came from the keyboard, so the panel takes focus. */
  tabs: boolean;
};

let pendingTabFocus: string | null = null;

export function rememberComputerPanelOpen(open: ComputerPanelOpen): void {
  pendingTabFocus = open.tabs ? open.botId : null;
}

/** One shot per open: a panel that remounts for the same bot (a bot switch, or
 * React's double-invoked effects in development) must not take focus again. */
export function takeComputerPanelTabFocus(botId: string): boolean {
  if (pendingTabFocus !== botId) return false;
  pendingTabFocus = null;
  return true;
}

/** The panel's own tab row. A browser tab strip nested in a panel is not it. */
function entryTab(root: HTMLElement | null): HTMLElement | null {
  for (const list of root?.querySelectorAll<HTMLElement>('[role="tablist"]') ?? []) {
    if (list.closest('[role="tabpanel"]')) continue;
    return list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  }
  return null;
}

/** The first thing a keyboard user should reach: the active tab, or the close
 * button when the panel has no tab row. */
export function focusComputerPanelEntry(root: HTMLElement | null): void {
  (entryTab(root) ?? root?.querySelector<HTMLElement>("[data-panel-close]"))?.focus();
}

/** A panel's side of the hand-off: the one-shot intent is taken on the first
 * render, the entry point is focused a frame later, and the ring then follows
 * `selection` (the panel's own tab) until the keyboard user leaves the tab row. */
export function useComputerPanelEntry(botId: string, selection?: unknown): RefObject<HTMLElement | null> {
  const panelRef = useRef<HTMLElement>(null);
  // One shot per open, and it must survive React's double-invoked development effects.
  const entryFocus = useRef<boolean | undefined>(undefined);
  const following = useRef(false);
  if (entryFocus.current === undefined) entryFocus.current = takeComputerPanelTabFocus(botId);
  useEffect(() => {
    if (!entryFocus.current) return;
    const frame = requestAnimationFrame(() => {
      focusComputerPanelEntry(panelRef.current);
      following.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  // Auto resolves its surface long after the panel is up, and a data result or a
  // sign-in moves the tab too.
  useEffect(() => {
    if (!following.current) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active.getAttribute("role") !== "tab" || !panelRef.current?.contains(active)) {
      following.current = false;
      return;
    }
    focusComputerPanelEntry(panelRef.current);
  }, [selection]);
  return panelRef;
}
