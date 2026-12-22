import { GitBranch, Wrench } from "lucide-react";
import { useMessageSearch } from "@/hooks/use-message-search";
import { t } from "@/lib/i18n";
import { useStore, formatTime } from "@/state/store";
import { BotAvatar } from "./Avatar";
import { cn } from "@/lib/cn";
import type { SearchHit } from "@/lib/search-hit";
import { landOnSearchHit } from "@/lib/open-message";

export const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;
const LIMIT = 40;

export function SearchResults({ query, onLanded }: { query: string; onLanded: () => void }) {
  const { state, dispatch } = useStore();
  const q = query.trim();
  const { hits, settled, failed } = useMessageSearch(q.length < MIN_QUERY ? "" : q, LIMIT, DEBOUNCE_MS);

  if (q.length < MIN_QUERY) return null;

  const land = async (hit: SearchHit) => {
    try {
      await landOnSearchHit(hit, state, dispatch);
      onLanded();
    } catch (e) {
      dispatch({ type: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="mt-2 border-t border-hairline/40 pt-2">
      <div className="px-3 pb-1 text-xs font-medium text-ink-secondary">
        {t("sidebar.search.messages")}{settled && !failed ? ` · ${hits.length}${hits.length === LIMIT ? "+" : ""}` : ""}
      </div>
      {failed && <div role="status" className="px-3 py-2 text-base text-ink-secondary">{t("commandPalette.searchFailed")}</div>}
      {settled && !failed && hits.length === 0 && <div className="px-3 py-3 text-base text-ink-secondary">{t("sidebar.search.none", { query: q })}</div>}
      {hits.map((hit) => {
        const bot = hit.botId ? state.bots.find((b) => b.id === hit.botId) : undefined;
        const before = hit.snippet.slice(0, hit.matchStart);
        const match = hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength);
        const after = hit.snippet.slice(hit.matchStart + hit.matchLength);
        return (
          <button
            key={`${hit.threadId}:${hit.messageId}`}
            onClick={() => void land(hit)}
            className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-fill"
          >
            {bot ? (
              <BotAvatar bot={bot} state="idle" size={26} animated={false} />
            ) : (
              <span className="flex size-6.5 shrink-0 items-center justify-center rounded-full bg-raised text-xs text-ink-secondary">#</span>
            )}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-1.5 text-sm text-ink-secondary">
                <span className="truncate font-medium text-ink">{hit.from ?? hit.name}</span>
                {hit.task ? <span className="truncate">· {hit.task}</span> : null}
                <span className="ml-auto shrink-0 tabular-nums">{formatTime(hit.at)}</span>
              </span>
              <span dir="auto" className={cn("mt-0.5 line-clamp-2 text-base leading-snug", hit.role === "user" ? "text-ink" : "text-ink-secondary")}>
                {hit.kind === "activity" && <Wrench size={11} className="mr-1 inline text-ink-secondary" />}
                {before}
                <mark className="rounded-sm bg-accent/25 px-0.5 text-ink">{match}</mark>
                {after}
              </span>
              {!hit.onActivePath && (
                <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-secondary">
                  <GitBranch size={10} /> {t("sidebar.search.otherVersion")}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
