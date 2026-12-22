// Rows are `display: contents` wrappers with no box, so their last child is what gets scrolled and highlighted.
import { useEffect } from "react";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { highlightCurrent, matchRanges } from "@/lib/find-highlights";

const FLASH_MS = 2500;
const DRAWING_TRIES = 3;

/** The row of a message; one that draws nothing, such as a hidden step, gives way to the next one that does. */
function rowOf(messageId: string, orNext: boolean): HTMLElement | null {
  const wrapper = document.querySelector<HTMLElement>(`[data-mid="${CSS.escape(messageId)}"]`);
  if (!wrapper || wrapper.lastElementChild || !orNext) return wrapper?.lastElementChild as HTMLElement | null;
  const rows = [...document.querySelectorAll<HTMLElement>("[data-mid]")];
  return (rows.slice(rows.indexOf(wrapper)).find((row) => row.lastElementChild)?.lastElementChild ?? null) as HTMLElement | null;
}

/** Rings the message's own bubbles, or washes a row that has none; returns the way to stop. */
function flash(row: HTMLElement): () => void {
  const bubbles = [...row.querySelectorAll<HTMLElement>("[data-chat-bubble]")].filter((bubble) => !bubble.querySelector("[data-chat-bubble]"));
  const [name, elements] = bubbles.length ? ["message-flash", bubbles] as const : ["message-flash-card", [row]] as const;
  for (const element of elements) element.classList.add(name);
  return () => { for (const element of elements) element.classList.remove(name); };
}

export function useFocusMessage(threadId: string, ready: boolean) {
  const focus = useStoreSelector((state) => state.focusMessage), dispatch = useStoreDispatch();
  useEffect(() => {
    if (!focus || focus.consumed || focus.threadId !== threadId || !ready) return;
    let tries = 0;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;
    let scrollFrame: number | null = null;
    let target: HTMLElement | null = null;
    let unmark = () => {};
    const attempt = () => {
      if (cancelled) return;
      const row = rowOf(focus.messageId, tries >= DRAWING_TRIES);
      target = focus.matchText ? row?.querySelector<HTMLElement>("[data-chat-bubble]") ?? row : row;
      if (!target) {
        if (tries++ < 20) retryTimer = setTimeout(attempt, 100);
        return;
      }
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      target.scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" });
      // A reply split into bubbles and table cards has several text roots.
      const roots = [...target.querySelectorAll<HTMLElement>(".chat-md, .chat-text")];
      const match = (roots.length ? roots : [target]).flatMap((root) => matchRanges(root, focus.matchText ?? "", 1))[0];
      if (match) {
        unmark = highlightCurrent(match);
        scrollFrame = requestAnimationFrame(() => {
          const scroller = target?.closest<HTMLElement>(".overflow-y-auto");
          if (!scroller) return;
          const box = match.getBoundingClientRect();
          const viewport = scroller.getBoundingClientRect();
          scroller.scrollTop += box.top + box.height / 2 - viewport.top - viewport.height / 2;
        });
      } else {
        unmark = flash(row!);
        flashTimer = setTimeout(unmark, FLASH_MS);
      }
      // `consumed` is deliberately not a dependency, so this flash survives the bookkeeping update.
      dispatch({ type: "focusMessageConsumed", nonce: focus.nonce });
    };
    attempt();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (flashTimer) clearTimeout(flashTimer);
      if (scrollFrame !== null) cancelAnimationFrame(scrollFrame);
      unmark();
    };
  }, [dispatch, focus?.nonce, focus?.threadId, focus?.messageId, threadId, ready]);
}
