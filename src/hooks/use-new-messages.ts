import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import type { Message } from "@/state/store-types";

const NO_NEWS: ReadonlySet<Message["kind"]> = new Set<Message["kind"]>(["activity", "digest", "compaction"]);

function newsAfter(messages: readonly Message[], start: number): Message[] {
  return start < 0 ? [] : messages.slice(start).filter((message) => message.role === "bot" && !NO_NEWS.has(message.kind));
}

/** What the reader has not seen yet: unread rows above the view, and rows that arrived under it since they left the end. */
export function useNewMessages({ conversation, messages, scrollRef, unreadId, following }: {
  conversation: string;
  messages: readonly Message[];
  scrollRef: RefObject<HTMLElement | null>;
  unreadId: string | null;
  following: boolean;
}): { above: number; below: number; firstUnreadId: string | null; dismissAbove: () => void; dismissBelow: () => void } {
  const newestId = messages.at(-1)?.id;
  const [seen, setSeen] = useState({ conversation, newestId });
  if (seen.conversation !== conversation || (following && seen.newestId !== newestId)) setSeen({ conversation, newestId });
  const below = useMemo(() => {
    if (following || !seen.newestId) return 0;
    const at = messages.findIndex((message) => message.id === seen.newestId);
    return at < 0 ? 0 : newsAfter(messages, at + 1).length;
  }, [following, messages, seen.newestId]);

  const [reachedId, setReachedId] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const waiting = unreadId !== null && unreadId !== reachedId;
  useEffect(() => {
    const scroller = scrollRef.current;
    setAway(false);
    if (!scroller || !waiting) return;
    const look = () => {
      const line = scroller.querySelector("[data-unread-divider]");
      const top = scroller.getBoundingClientRect().top + (parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0);
      if (line && line.getBoundingClientRect().bottom >= top) setReachedId(unreadId);
      else setAway(true);
    };
    const frame = requestAnimationFrame(look);
    scroller.addEventListener("scroll", look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", look);
    };
  }, [conversation, scrollRef, unreadId, waiting]);
  const unread = useMemo(() => waiting && away ? newsAfter(messages, messages.findIndex((message) => message.id === unreadId)) : [], [waiting, away, messages, unreadId]);

  return {
    above: unread.length,
    below,
    firstUnreadId: unread[0]?.id ?? null,
    dismissAbove: useCallback(() => setReachedId(unreadId), [unreadId]),
    dismissBelow: useCallback(() => setSeen({ conversation, newestId }), [conversation, newestId]),
  };
}
