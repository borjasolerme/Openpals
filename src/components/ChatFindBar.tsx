import { useEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";

import { cn } from "@/lib/cn";
import { clearCurrentHighlight, highlightMatches } from "@/lib/find-highlights";
import { landOnSearchHit } from "@/lib/open-message";
import { t } from "@/lib/i18n";
import { imeComposing } from "@/lib/send-key";
import type { SearchHit } from "@/lib/search-hit";
import { api, useStore } from "@/state/store";
import { IconButton } from "./ui/IconButton";

/** The find box over the transcript's top corner. Every match in the rows of `transcriptRef` is tinted while it is open. */
export function ChatFindBar({ threadId, transcriptRef, onClose }: { threadId: string; transcriptRef: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [index, setIndex] = useState(0);
  /** Whether `hits` answers a search, perhaps the one before the words now in the box. */
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => clearCurrentHighlight, []);
  useEffect(() => transcriptRef.current ? highlightMatches(transcriptRef.current, query) : undefined, [query, threadId, transcriptRef]);

  useEffect(() => {
    const trimmed = query.trim();
    const request = ++requestRef.current;
    if (!trimmed) {
      setHits([]);
      setIndex(0);
      setAnswered(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void api(`/api/search?q=${encodeURIComponent(trimmed)}&limit=100&threadId=${encodeURIComponent(threadId)}`)
        .then((body) => {
          if (request !== requestRef.current) return;
          setHits(Array.isArray(body?.hits) ? body.hits : []);
          setIndex(0);
        })
        .catch((error) => {
          if (request !== requestRef.current) return;
          setHits([]);
          dispatch({ type: "error", message: error instanceof Error ? error.message : t("chat.find.failed") });
        })
        .finally(() => {
          if (request === requestRef.current) setAnswered(true);
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [dispatch, query, threadId]);

  const land = (next: number) => {
    const hit = hits[next];
    if (!hit) return;
    setIndex(next);
    void landOnSearchHit(hit, state, dispatch).catch((error) =>
      dispatch({ type: "error", message: error instanceof Error ? error.message : t("chat.find.unavailable") }),
    );
  };
  const move = (delta: number) => {
    if (!hits.length) return;
    land((index + delta + hits.length) % hits.length);
  };

  useEffect(() => {
    if (hits[0]) land(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hits]);

  return (
    <div
      role="search"
      className="popover-surface absolute end-4 z-[26] flex h-8.5 max-w-[calc(100%-2rem)] animate-find-in items-center gap-0.5 rounded-find border-[0.5px] border-line-strong px-1.5 shadow-base outline-offset-1 outline-focus has-[input:focus-visible]:outline-2"
      style={{ top: "calc(var(--glass-top, 0px) + 8px)" }}
    >
      <Search size={14} aria-hidden="true" className="ms-1 shrink-0 text-ink-tertiary" />
      <input
        ref={inputRef}
        dir="auto"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (imeComposing(event.nativeEvent)) { event.stopPropagation(); return; }
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "Enter") {
            event.preventDefault();
            move(event.shiftKey ? -1 : 1);
          }
        }}
        placeholder={t("chat.find.placeholder")}
        aria-label={t("chat.find.placeholder")}
        className="w-37 min-w-0 bg-transparent px-1 text-base text-ink outline-none placeholder:text-ink-tertiary"
      />
      <span role="status" className={cn("min-w-10 px-1 text-end text-sm tabular-nums", answered && !hits.length ? "text-danger" : "text-ink-tertiary")}>
        {answered && <>
          <span aria-hidden="true">{hits.length ? index + 1 : 0}/{hits.length}</span>
          <span className="sr-only">{hits.length ? t("chat.find.position", { index: index + 1, count: hits.length }) : t("chat.find.noResults")}</span>
        </>}
      </span>
      <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line" />
      <IconButton size="sm" onClick={() => move(-1)} disabled={!hits.length} label={t("chat.find.previous")} icon={<ChevronUp size={15} />} />
      <IconButton size="sm" onClick={() => move(1)} disabled={!hits.length} label={t("chat.find.next")} icon={<ChevronDown size={15} />} />
      <IconButton size="sm" onClick={onClose} label={t("chat.find.close")} icon={<X size={15} />} />
    </div>
  );
}
