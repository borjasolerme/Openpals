import type { ReactNode } from "react";
import { Clock3, History, MessagesSquare, Search, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { SearchHit } from "@/lib/search-hit";
import type { MatchRange } from "@/lib/search-text";
import { visibleMessages } from "@/state/store";
import type { AppState, Bot, Message } from "@/state/store-types";
import { lastNonReceipt } from "@/lib/receipts";
import { botShowsUnread } from "@/lib/bot-unread";
import { BotAvatar } from "./Avatar";
import { ShortcutKeycap } from "./SidebarRowMarkers";
import { threadUpdatedLabel } from "./SidebarThreadRow";
import { StackedMascots } from "./StackedMascots";
import type { PaletteEntry } from "./palette-entries";
import { botPreview } from "./sidebar-preview";

export type PaletteLine = PaletteEntry | { kind: "message"; key: string; hit: SearchHit; open: () => Promise<void> } | { kind: "more"; key: string; open: () => void };

type Look = {
  lead: ReactNode;
  name: ReactNode;
  /** Under the name, and what it is at its end. */
  detail?: string;
  at?: number;
  kind?: string;
  unread?: boolean;
  tag?: string;
};

function Marked({ text, ranges, className }: { text: string; ranges: readonly MatchRange[]; className: string }) {
  if (!ranges.length) return text;
  const parts: ReactNode[] = [];
  let from = 0;
  for (const [start, end] of ranges) {
    if (start < from) continue;
    parts.push(text.slice(from, start), <mark key={start} className={cn("bg-transparent text-inherit", className)}>{text.slice(start, end)}</mark>);
    from = end;
  }
  return <>{parts}{text.slice(from)}</>;
}

const LEAD_IN = 32;

/** The matched words of a message, with a little of what comes before so that they show on one line. */
export function snippetAround({ snippet, matchStart, matchLength }: Pick<SearchHit, "snippet" | "matchStart" | "matchLength">): { text: string; range: MatchRange } {
  const cut = Math.max(0, matchStart - LEAD_IN);
  const text = (cut ? "…" : "") + snippet.slice(cut);
  const start = matchStart - cut + (cut ? 1 : 0);
  return { text, range: [start, start + matchLength] };
}

function IconTile({ icon: Icon }: { icon: LucideIcon }) {
  return <span className="flex size-6 items-center justify-center rounded-md bg-fill text-ink-secondary"><Icon size={14} aria-hidden="true" /></span>;
}

const botLead = (bot: Bot) => <BotAvatar bot={bot} state="idle" size={24} animated={false} />;

function lineOf(messages: Message[], text: string): Pick<Look, "detail" | "at"> {
  const last = lastNonReceipt(messages);
  return last ? { detail: text, at: last.at } : { detail: t("sidebar.preview.noMessages") };
}

function look(line: PaletteLine, state: AppState, advanced: boolean): Look {
  if (line.kind === "more") return { lead: <IconTile icon={History} />, name: t("commandPalette.moreMessages") };
  if (line.kind === "message") {
    const { hit } = line;
    const { text, range } = snippetAround(hit);
    const bot = state.bots.find((candidate) => candidate.id === hit.botId);
    const room = hit.groupId !== undefined && hit.from !== undefined;
    const who = hit.role === "user" ? t("commandPalette.youTo", { name: hit.name }) : room ? `${hit.from} · ${hit.name}` : t("commandPalette.toYou", { name: hit.from ?? hit.name });
    return {
      lead: bot ? botLead(bot) : <IconTile icon={MessagesSquare} />,
      name: <Marked text={text} ranges={[range]} className="font-semibold" />,
      detail: who, at: hit.at, kind: t("commandPalette.kind.message"),
    };
  }
  const name = <Marked text={line.name} ranges={line.match.ranges} className="font-semibold" />;
  switch (line.kind) {
    case "bot":
    case "archived": {
      const visible = visibleMessages(line.bot);
      return {
        lead: botLead(line.bot), name, ...lineOf(visible, botPreview(line.bot, visible, state.instances, advanced)),
        kind: t("commandPalette.kind.bot"), unread: line.kind === "bot" && botShowsUnread(line.bot),
        tag: line.kind === "archived" ? t("commandPalette.archived") : undefined,
      };
    }
    case "room": {
      const members = line.group.memberIds.flatMap((id) => state.bots.find((bot) => bot.id === id) ?? []);
      return {
        lead: <StackedMascots members={members} size="mini" />, name, detail: members.map((bot) => bot.name).join(", "),
        kind: t("commandPalette.kind.group"), unread: line.group.unread,
      };
    }
    case "thread":
      return { lead: <IconTile icon={MessagesSquare} />, name, detail: line.group.name, at: line.task.updatedAt ?? line.task.createdAt, kind: t("commandPalette.kind.thread"), unread: line.task.unread };
    case "routine":
      return { lead: <IconTile icon={line.icon ?? Clock3} />, name, detail: line.detail, kind: t("commandPalette.kind.automation") };
    case "action":
    case "settings":
      return { lead: <IconTile icon={line.icon ?? Search} />, name, detail: line.detail };
  }
}

export const paletteRowId = (key: string) => `palette-${key.replace(/[^\w-]/g, "_")}`;

/** One thing ⌘K found, on two lines. */
export function PaletteRow({ line, state, advanced, now, selected, shortcut, onPick, onPoint }: {
  line: PaletteLine;
  state: AppState;
  advanced: boolean;
  now: number;
  selected: boolean;
  /** Its number while ⌘ is held. */
  shortcut?: number;
  onPick: () => void;
  onPoint: () => void;
}) {
  const { lead, name, detail, at, kind, unread, tag } = look(line, state, advanced);
  const under = [detail, at !== undefined && threadUpdatedLabel(at, now)].filter(Boolean).join(" · ");
  return (
    <div
      role="option"
      id={paletteRowId(line.key)}
      aria-selected={selected}
      data-palette-row={line.key}
      onClick={onPick}
      // mousemove, not mouseenter: rows shifting under a resting pointer must not steal the keyboard selection.
      onMouseMove={onPoint}
      className={cn("flex h-12.25 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-start", selected && "bg-menu-hover")}
    >
      <span className="flex size-6 shrink-0 items-center justify-center">{lead}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span dir="auto" className="min-w-0 truncate text-lg leading-5 text-ink">{name}</span>
          {tag && <span className="shrink-0 rounded-full bg-fill px-1.5 text-xs text-ink-secondary">{tag}</span>}
        </span>
        {(under || kind) && (
          <span className="flex min-w-0 items-baseline gap-2 text-base leading-4.5 text-ink-secondary">
            <span dir="auto" className="min-w-0 flex-1 truncate">{under}</span>
            {kind && <span className="shrink-0 text-ink-tertiary">{kind}</span>}
          </span>
        )}
      </span>
      {shortcut ? <ShortcutKeycap number={shortcut} /> : unread && <span role="img" aria-label={t("task.unread")} className="size-2 shrink-0 rounded-full bg-accent" />}
    </div>
  );
}
