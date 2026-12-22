import { useState } from "react";
import { AppWindow, Download, FileText, Image, MessageSquare, Star } from "lucide-react";
import type { LibraryItem } from "../../shared/library";
import { cn } from "@/lib/cn";
import { t, useShownLocale } from "@/lib/i18n";
import { libraryFilters, libraryKind, libraryPeriods, matchingLibrary, useLibrary, type LibraryFilter, type LibraryKind, type LibraryOwner, type LibraryPeriod } from "@/lib/library";
import { landOnMessage } from "@/lib/open-message";
import { localizedRelativeTime } from "@/lib/relative-time";
import type { LocaleKey } from "@/locales";
import { useStore } from "@/state/store";
import { saveFailureText, useLocalFileSave } from "./AttachmentPreview";
import { filePreview } from "./file-preview";
import { SkillMenu } from "./bot-settings/SkillsSection";
import { CardLabel, RowIcon, rowCls } from "./bot-panel/rows";
import { Chip } from "./ui/Chip";
import { ErrorLine } from "./ui/ErrorLine";
import { IconButton } from "./ui/IconButton";
import { SearchField } from "./ui/SearchField";
import { Skeleton } from "./ui/Skeleton";

const FIRST_SHOWN = 5;
const KIND_ICON = { media: Image, file: FileText, app: AppWindow } as const satisfies Record<LibraryKind, unknown>;
const FILTER_LABEL: Record<LibraryFilter, LocaleKey> = { all: "library.all", starred: "library.starred", media: "library.media", file: "botPanel.library.files", app: "botPanel.library.apps" };
const PERIOD_LABEL: Record<LibraryPeriod, LocaleKey> = { starred: "library.starred", today: "chat.day.today", week: "usage.page.week", older: "library.older" };

function LibraryRow({ item, onStar, onShow }: { item: LibraryItem; onStar: () => void; onShow: () => void }) {
  const kind = libraryKind(item);
  const name = item.unnamed && kind === "media" ? t("attach.image") : item.name;
  const message = { threadId: item.threadId, messageId: item.messageId };
  const save = useLocalFileSave(item.path ?? "", item.name, message);
  const preview = filePreview(item.path ?? "", item.name, message);
  const file = item.kind === "file";
  const locale = useShownLocale();
  return (
    <li data-library-item={item.key}>
      <div className={cn(rowCls, "group/item relative rounded-lg hover:bg-fill")}>
        <RowIcon icon={KIND_ICON[kind]} />
        <button
          type="button"
          onClick={(event) => (!file ? onShow() : preview.opens ? preview.show(event) : void save.save())}
          disabled={save.state === "saving"}
          title={name}
          className="min-w-0 flex-1 text-left after:absolute after:inset-0"
        >
          <span dir="auto" className="block truncate text-lg text-ink md:text-base">{name}</span>
        </button>
        <span className="shrink-0 text-sm text-ink-tertiary group-focus-within/item:hidden group-hover/item:hidden touch:hidden">{localizedRelativeTime(item.at, locale)}</span>
        <span className={cn("relative -my-1 flex shrink-0 items-center", !item.starred && "hidden group-focus-within/item:flex group-hover/item:flex touch:flex")}>
          <IconButton
            size="sm"
            aria-pressed={Boolean(item.starred)}
            label={t(item.starred ? "library.unstarItem" : "library.starItem", { name })}
            onClick={onStar}
            icon={<Star size={14} aria-hidden="true" className={cn(item.starred && "fill-current")} />}
          />
        </span>
        <span className="relative -my-1 hidden shrink-0 group-focus-within/item:flex group-hover/item:flex has-[[aria-expanded=true]]:flex touch:flex">
          <SkillMenu
            label={t("library.actions", { name })}
            items={[
              { key: "show", label: t("library.showInChat"), icon: <MessageSquare size={15} />, onSelect: onShow },
              ...(file ? [{ key: "save", label: t("library.saveCopy"), icon: <Download size={15} />, onSelect: () => void save.save() }] : []),
            ]}
          />
        </span>
      </div>
      {save.state === "failed" && <ErrorLine className="px-2 pb-1.5">{saveFailureText(save)}</ErrorLine>}
      {save.state === "saved" && <p role="status" className="px-2 pb-1.5 text-sm text-ink-secondary">{save.savedTo ? t("attach.savedTo", { path: save.savedTo }) : t("attach.downloaded")}</p>}
    </li>
  );
}

function LibraryGroup({ label, items, row }: { label: string; items: LibraryItem[]; row: (item: LibraryItem) => React.ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST_SHOWN);
  return (
    <section data-library-group>
      <CardLabel>{label}</CardLabel>
      <ul>{shown.map(row)}</ul>
      {shown.length < items.length && (
        <button type="button" onClick={() => setAll(true)} className={cn(rowCls, "w-full rounded-lg text-left text-base text-ink-secondary hover:bg-fill hover:text-ink md:text-sm")}>
          {t("attach.showMore", { count: items.length - shown.length })}
        </button>
      )}
    </section>
  );
}

/** What was made in a bot's or a group's conversations: searched, filtered, starred, and opened where it was sent. */
export function LibraryList({ owner, version, empty, onShown }: { owner: LibraryOwner; version: string; empty: string; onShown: () => void }) {
  const { state, dispatch } = useStore();
  const library = useLibrary(owner, version);
  const [query, setQuery] = useState("");
  const [chosen, setFilter] = useState<LibraryFilter>("all");
  const [problem, setProblem] = useState<string | null>(null);

  if (!library.items) {
    return library.failed
      ? <ErrorLine className="py-4">{t("library.failed")}</ErrorLine>
      : <div role="status" aria-label={t("common.checking")} className="space-y-2 py-3">{[0, 1, 2].map((row) => <Skeleton key={row} className="h-8 rounded-lg" />)}</div>;
  }
  if (library.items.length === 0) return <p data-library-empty className="px-3 py-7 text-center text-base text-ink-tertiary">{empty}</p>;

  const filters = libraryFilters(library.items);
  const filter = filters.includes(chosen) ? chosen : "all";
  const items = matchingLibrary(library.items, filter, query);
  const failed = (error: unknown) => setProblem(error instanceof Error && error.message ? error.message : t("library.failed"));
  const show = ({ threadId, messageId }: LibraryItem) => {
    setProblem(null);
    const place = owner.kind === "bots" ? { botId: owner.id } : { groupId: owner.id };
    landOnMessage({ ...place, threadId, messageId, onActivePath: true }, state, dispatch).then(onShown, failed);
  };
  const row = (item: LibraryItem) => (
    <LibraryRow key={item.key} item={item} onShow={() => show(item)} onStar={() => { setProblem(null); library.star(item, !item.starred).catch(failed); }} />
  );
  return (
    <div data-library className="space-y-2.5">
      <SearchField value={query} onChange={setQuery} label={t("botSettings.search")} />
      {filters.length > 0 && (
        <div role="group" aria-label={t("library.filter")} className="flex flex-wrap gap-1.5">
          {filters.map((option) => <Chip key={option} size="sm" selected={option === filter} data-library-filter={option} onClick={() => setFilter(option)}>{t(FILTER_LABEL[option])}</Chip>)}
        </div>
      )}
      {problem && <ErrorLine>{problem}</ErrorLine>}
      {items.length === 0
        ? <p role="status" className="px-3 py-7 text-center text-base text-ink-tertiary">{t("library.noMatches")}</p>
        : query.trim() || filter === "starred"
          ? <ul>{items.map(row)}</ul>
          : libraryPeriods(items).map(({ period, items: made }) => <LibraryGroup key={`${filter}:${period}`} label={t(PERIOD_LABEL[period])} items={made} row={row} />)}
    </div>
  );
}
