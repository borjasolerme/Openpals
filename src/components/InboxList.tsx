import { Check } from "lucide-react";
import type { InboxItem, InboxReason } from "../../shared/inbox";
import { plainPreviewText } from "../../shared/plain-preview";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { BotAvatar, type BotAvatarProps } from "./Avatar";
import { threadUpdatedLabel } from "./SidebarThreadRow";
import { IconButton } from "./ui/IconButton";

const REASON_TEXT: Partial<Record<InboxReason, LocaleKey>> = { "signed-out": "inbox.signedOut", place: "inbox.place" };

export const inboxLine = (item: InboxItem): string => item.text ? plainPreviewText(item.text) : t(REASON_TEXT[item.reason] ?? "inbox.waiting");

export interface InboxListProps {
  items: readonly InboxItem[];
  bots: ReadonlyArray<BotAvatarProps["bot"] & { id: string }>;
  now: number;
  onOpen: (item: InboxItem) => void;
  /** Absent: a row has nothing left to finish. */
  onDone?: (item: InboxItem) => void;
}

/** What rests on the person, then what is new. */
export function InboxList({ items, ...row }: InboxListProps) {
  const needs = items.filter((item) => item.needsYou);
  const fresh = items.filter((item) => !item.needsYou);
  return (
    <>
      {needs.length > 0 && <InboxSection title={t("inbox.needsYou")} items={needs} {...row} />}
      {fresh.length > 0 && <InboxSection title={t("inbox.new")} items={fresh} {...row} />}
    </>
  );
}

export function InboxSection({ title, items, bots, now, onOpen, onDone }: InboxListProps & { title: string }) {
  return (
    <section aria-label={title}>
      <h3 className="px-2.5 pb-1 pt-3 text-base font-normal text-ink-secondary">{title}</h3>
      <ul>
        {items.map((item) => (
          <InboxRow key={item.id} item={item} bot={bots.find((bot) => bot.id === item.botId)} now={now} onOpen={() => onOpen(item)} onDone={onDone && (() => onDone(item))} />
        ))}
      </ul>
    </section>
  );
}

function InboxRow({ item, bot, now, onOpen, onDone }: { item: InboxItem; bot: BotAvatarProps["bot"] | undefined; now: number; onOpen: () => void; onDone?: () => void }) {
  return (
    <li data-inbox-item={item.id} className="group relative">
      <button type="button" onClick={onOpen} className="flex w-full gap-2.5 rounded-xl px-2.5 py-2 text-start hover:bg-fill focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
        <span aria-hidden="true" className="mt-0.5 shrink-0"><BotAvatar bot={bot ?? { name: item.botName, color: "silver" }} size={28} state="happy" animated={false} label="" /></span>
        <span className="min-w-0 flex-1">
          <span className="flex h-5 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-base font-medium text-ink">
              {item.botName}{item.roomName && <span className="font-normal text-ink-secondary"> · {item.roomName}</span>}
            </span>
            {item.at > 0 && <span className={cn("shrink-0 text-sm text-ink-tertiary", onDone && "group-hover:opacity-0 group-focus-within:opacity-0 touch:me-8 touch:opacity-100")}>{threadUpdatedLabel(item.at, now)}</span>}
          </span>
          <span dir="auto" className={cn("mt-0.5 line-clamp-2 text-base leading-snug", item.needsYou ? "text-ink" : "text-ink-secondary")}>
            {inboxLine(item)}
          </span>
        </span>
      </button>
      {onDone && <IconButton size="sm" onClick={onDone} label={t("inbox.done")} icon={<Check size={15} />}
        className="absolute end-2 top-1.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100" />}
    </li>
  );
}
