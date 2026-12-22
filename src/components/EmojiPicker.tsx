import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Pin, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { emojiCatalog, searchEmoji, type EmojiEntry, type EmojiGroupId } from "@/lib/emoji-catalog";
import { MAX_PINNED_EMOJI, togglePinnedEmoji, useEmojiPreferences } from "@/lib/emoji-preferences";
import { t, useShownLocale } from "@/lib/i18n";
import { imeComposing } from "@/lib/send-key";
import type { LocaleKey } from "@/locales";
import { IconButton } from "./ui/IconButton";

const COLUMNS = 9;

const GROUP_LABEL: Record<EmojiGroupId, LocaleKey> = {
  smileys: "chat.emoji.smileys",
  people: "chat.emoji.people",
  nature: "chat.emoji.nature",
  food: "chat.emoji.food",
  activity: "chat.emoji.activity",
  travel: "chat.emoji.travel",
  objects: "chat.emoji.objects",
  symbols: "chat.emoji.symbols",
  flags: "chat.emoji.flags",
};

interface Section {
  id: string;
  label: string;
  entries: readonly EmojiEntry[];
}

const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };

export default function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const locale = useShownLocale();
  const { pinned, recent } = useEmojiPreferences();
  const [query, setQuery] = useState("");
  const [pinning, setPinning] = useState(false);
  const [full, setFull] = useState(false);
  const catalog = useMemo(() => emojiCatalog(locale), [locale]);
  const names = useMemo(() => new Map(catalog.flatMap((group) => group.entries).map((entry) => [entry.emoji, entry.name])), [catalog]);
  const found = useMemo(() => query.trim() ? searchEmoji(catalog, query) : null, [catalog, query]);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();

  const named = (emoji: readonly string[]) => emoji.map((one) => ({ emoji: one, name: names.get(one) ?? one }));
  const all: Section[] = found ? [{ id: "found", label: t("chat.emoji.title"), entries: found }] : [
    { id: "pinned", label: t("chat.emoji.pinned"), entries: named(pinned) },
    { id: "recent", label: t("chat.emoji.recent"), entries: named(recent.filter((emoji) => !pinned.includes(emoji)).slice(0, 2 * COLUMNS)) },
    ...catalog.map((group) => ({ id: group.id, label: t(GROUP_LABEL[group.id]), entries: group.entries })),
  ];
  const sections = all.filter((section) => section.entries.length);

  const togglePin = (emoji: string) => setFull(!togglePinnedEmoji(emoji));
  const choose = (emoji: string) => pinning ? togglePin(emoji) : onPick(emoji);
  const buttons = () => [...(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = steps[event.key];
    if (step === undefined) return;
    const cells = buttons();
    const at = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl" && Math.abs(step) === 1;
    const next = at + (rtl ? -step : step);
    if (next < 0) field.current?.focus();
    else cells[Math.min(next, cells.length - 1)]?.focus();
  };

  return (
    <div role="dialog" aria-label={t("chat.emoji.title")} className="popover-surface flex w-70 max-w-[calc(100vw-1rem)] animate-pop-in flex-col overflow-hidden rounded-2xl border border-hairline/50 text-ink shadow-lg">
      <div className="flex items-center gap-1.5 border-b-[0.5px] border-line-strong ps-3 pe-1.5">
        <Search size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
        <input
          ref={field}
          autoFocus
          dir="auto"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (imeComposing(event.nativeEvent)) return event.stopPropagation();
            if (event.key !== "ArrowDown" && !(event.key === "Enter" && found?.length)) return;
            event.preventDefault();
            if (event.key === "Enter") choose(found![0]!.emoji);
            else buttons()[0]?.focus();
          }}
          placeholder={t("chat.emoji.search")}
          aria-label={t("chat.emoji.search")}
          className="h-10 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-tertiary"
        />
        <IconButton size="sm" active={pinning} aria-pressed={pinning} onClick={() => { setPinning((on) => !on); setFull(false); }} label={t("chat.emoji.pinMode")} icon={<Pin size={14} aria-hidden="true" />} />
      </div>
      {full ? <p role="alert" className="px-3 pt-2 text-sm text-danger">{t("chat.emoji.pinFull", { count: MAX_PINNED_EMOJI })}</p>
        : pinning && <p className="px-3 pt-2 text-sm text-ink-secondary">{t("chat.emoji.pinHint")}</p>}
      <div ref={list} onKeyDown={walk} className="h-50 overflow-y-auto overscroll-contain px-2 pb-2">
        {sections.map((section) => (
          <section key={section.id} data-emoji-group={section.id} aria-labelledby={`${id}-${section.id}`} className="[contain-intrinsic-size:auto_300px] [content-visibility:auto]">
            <h3 id={`${id}-${section.id}`} className="px-1 pb-1 pt-2 text-sm font-medium text-ink-tertiary">{section.label}</h3>
            <div className="grid grid-cols-9">
              {section.entries.map(({ emoji, name }) => (
                <button
                  key={emoji}
                  type="button"
                  tabIndex={-1}
                  title={name}
                  aria-label={name}
                  aria-pressed={pinning ? pinned.includes(emoji) : undefined}
                  onClick={() => choose(emoji)}
                  onContextMenu={(event) => { event.preventDefault(); togglePin(emoji); }}
                  className={cn(
                    "flex aspect-square items-center justify-center rounded-md text-2xl leading-none hover:bg-fill focus-visible:bg-fill",
                    pinning && pinned.includes(emoji) && "bg-fill-strong",
                  )}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </section>
        ))}
        {!sections.length && <p role="status" className="px-1 py-6 text-center text-base text-ink-secondary">{t("chat.emoji.none")}</p>}
      </div>
      {!found && (
        <div className="flex items-center justify-between border-t-[0.5px] border-line-strong px-2 py-1">
          {catalog.map((group) => (
            <button
              key={group.id}
              type="button"
              title={t(GROUP_LABEL[group.id])}
              aria-label={t(GROUP_LABEL[group.id])}
              onClick={() => list.current?.querySelector(`[data-emoji-group="${group.id}"]`)?.scrollIntoView({ block: "start" })}
              className="flex size-7 items-center justify-center rounded-md text-xl leading-none hover:bg-fill"
            >
              <span aria-hidden="true">{group.entries[0]?.emoji}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
