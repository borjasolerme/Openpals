import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Search } from "lucide-react";
import { useMessageSearch } from "@/hooks/use-message-search";
import { useModifierHeld } from "@/hooks/use-modifier-held";
import { landOnSearchHit } from "@/lib/open-message";
import { t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";
import { searchWords } from "@/lib/search-text";
import { imeComposing } from "@/lib/send-key";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { windowRequest } from "@/lib/window-request";
import { useStore } from "@/state/store";
import { PaletteRow, paletteRowId, type PaletteLine } from "./PaletteRow";
import { paletteEntries } from "./palette-entries";
import { settingsPlaces } from "./settings-sections";
import { Skeleton } from "./ui/Skeleton";

const openRequest = windowRequest("open-command-palette");
export const openCommandPalette = openRequest.send;

const MESSAGE_DELAY_MS = 150;
const FEW_MESSAGES = 3;
const FIRST_SEARCH = 12;
const FULL_SEARCH = 50;
const SHOW_LOADING_MS = 500;
const LIST_ID = "command-palette-list";
const QUOTED = /^["“”«](.+?)["“”»]?$/u;

export function CommandPalette({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  openRequest.useOn(() => setOpen(true));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        setOpen((shown) => !shown);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    onOpenChange?.(open);
  }, [onOpenChange, open]);
  if (!open) return null;
  return <PaletteWindow opener={opener} onClose={() => setOpen(false)} />;
}

/** True once `waiting` has lasted long enough to be worth showing. */
function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), SHOW_LOADING_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);
  return slow;
}

function PaletteWindow({ opener, onClose }: { opener: { current: HTMLElement | null }; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const advanced = useAdvancedMode();
  const ownerOrAdmin = useOwnerOrAdmin();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [allMessages, setAllMessages] = useState(false);
  const [now] = useState(Date.now);
  const shortcutsShown = useModifierHeld();
  const typed = query.trim();
  const quoted = QUOTED.exec(typed)?.[1]?.trim();
  const { hits, settled, failed } = useMessageSearch(quoted ?? typed, allMessages ? FULL_SEARCH : FIRST_SEARCH, MESSAGE_DELAY_MS);
  const slow = useSlow(!settled);

  useEffect(() => {
    const before = opener;
    before.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  }, [opener]);
  const dismiss = () => {
    onClose();
    opener.current?.focus();
  };

  const words = searchWords(typed);
  const entries = quoted ? [] : typed && !words.length ? [] : paletteEntries({ state, dispatch, words, settings: settingsPlaces(state.config, ownerOrAdmin, advanced) });
  const everyMessage = allMessages || entries.length === 0;
  const shownHits = everyMessage ? hits : hits.slice(0, FEW_MESSAGES);
  const more = hits.length > shownHits.length || (!allMessages && hits.length >= FIRST_SEARCH);
  const lines: PaletteLine[] = [
    ...entries,
    ...shownHits.map((hit): PaletteLine => ({
      kind: "message", key: `message:${hit.threadId}:${hit.messageId}`, hit, open: () => landOnSearchHit(hit, state, dispatch),
    })),
    ...(more ? [{ kind: "more", key: "more", open: () => setAllMessages(true) } satisfies PaletteLine] : []),
  ];
  const selected = Math.max(0, Math.min(cursor, lines.length - 1));
  const selectedKey = lines[selected]?.key;

  useEffect(() => {
    if (selectedKey) document.getElementById(paletteRowId(selectedKey))?.scrollIntoView?.({ block: "nearest" });
  }, [selectedKey]);

  const pick = async (line: PaletteLine | undefined) => {
    if (!line) return;
    if (line.kind === "more") return line.open();
    onClose();
    try {
      await line.open();
    } catch (error) {
      dispatch({ type: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };
  const move = (step: 1 | -1) => setCursor(lines.length ? (selected + step + lines.length) % lines.length : 0);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (imeComposing(event.nativeEvent)) { event.stopPropagation(); return; }
    const readline = isMacPlatform() && event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    const numbered = (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && /^[1-9]$/.test(event.key);
    const act = event.key === "Escape" ? dismiss
      : event.key === "Tab" ? () => {}
        : event.key === "ArrowDown" || (readline && event.key === "n") ? () => move(1)
          : event.key === "ArrowUp" || (readline && event.key === "p") ? () => move(-1)
            : event.key === "Enter" ? () => void pick(lines[selected])
              : numbered ? () => void pick(lines[Number(event.key) - 1]) : null;
    if (!act) return;
    event.preventDefault();
    if (event.key === "Escape") event.stopPropagation();
    act();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[14vh]"
      onMouseDown={(event) => event.target === event.currentTarget && dismiss()}
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("commandPalette.title")}
        className="popover-surface flex h-[min(453px,72vh)] w-full max-w-140 flex-col overflow-hidden rounded-4xl border-[0.5px] border-line shadow-popup"
      >
        <div className="flex h-12.75 shrink-0 items-center gap-2.5 px-4">
          <Search size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={LIST_ID}
            aria-activedescendant={selectedKey && paletteRowId(selectedKey)}
            aria-autocomplete="list"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setCursor(0); setAllMessages(false); }}
            aria-label={t("commandPalette.searchLabel")}
            placeholder={t("commandPalette.searchPlaceholder")}
            className="w-full bg-transparent text-message text-ink placeholder:text-ink-tertiary focus:outline-none"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          <div id={LIST_ID} role="listbox" aria-label={t("commandPalette.title")} className="flex flex-col gap-0.5">
            {lines.map((line, index) => (
              <PaletteRow
                key={line.key}
                line={line}
                state={state}
                advanced={advanced}
                now={now}
                selected={index === selected}
                shortcut={shortcutsShown && index < 9 ? index + 1 : undefined}
                onPick={() => void pick(line)}
                onPoint={() => setCursor(index)}
              />
            ))}
          </div>
          {slow && hits.length === 0 && <LoadingRows />}
          <div role="status">
            {failed && <p className="px-2.5 py-3 text-base text-ink-secondary">{t("commandPalette.searchFailed")}</p>}
            {!lines.length && settled && !failed && (
              <p className="px-3 py-6 text-center text-base text-ink-secondary">{typed ? t("commandPalette.noMatch", { query: typed }) : t("commandPalette.empty")}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function LoadingRows() {
  return (
    <div data-palette-loading="" className="flex animate-fade-in flex-col gap-0.5 motion-reduce:animate-none">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex h-12.25 items-center gap-2.5 px-2.5">
          <Skeleton className="size-6 rounded-full" />
          <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-3 w-2/5" /><Skeleton className="h-2.5 w-3/5" /></span>
        </div>
      ))}
    </div>
  );
}
