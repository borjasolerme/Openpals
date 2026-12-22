import { memo, useEffect, useMemo, useState, type Dispatch, type MouseEvent } from "react";
import { Loader2, MoreHorizontal, Pin } from "lucide-react";
import { formatTime, visibleMessages, botOpensTo, openBot } from "@/state/store";
import type { Action, AppState, Bot, InstanceInfo, Message } from "@/state/store-types";
import { useRenameRequest } from "@/hooks/use-rename-request";
import { cn } from "@/lib/cn";
import { useDraftPreview } from "@/lib/drafts";
import { activeLocale, t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { useLiveMedia } from "@/lib/live-call-media";
import { stateForBot } from "@/lib/mascot";
import { lastNonReceipt } from "@/lib/receipts";
import type { BotDropPlace } from "@/lib/sidebar-bot-drop";
import type { SidebarDensity } from "@/lib/sidebar-preferences";
import { botListItemPointerIntent } from "@/lib/sidebar-selection";
import { BotAvatar } from "./Avatar";
import { BotEngineMark, BotModelBadge, botTooltip } from "./BotModelBadge";
import { SidebarBotRole } from "./BotRole";
import { liveBadgeFor } from "./LiveCallPill";
import { RenameTitle } from "./RenameTitle";
import { SidebarBotActivity, sidebarBotStatus } from "./SidebarBotActivity";
import { RailCallBadge, SidebarCallTime } from "./SidebarCallTime";
import { ROW_CYCLING, ROW_DOT_ROOM, ROW_NAME_BY_DOT, ROW_REACH, RowStatusText, ShortcutKeycap, StatusDot, asksForPerson, botDot, hasPicture, rowSurface, rowTone } from "./SidebarRowMarkers";
import { SIMPLE_ROW_FOCUS } from "./SidebarSimpleTop";
import { SidebarWorkingStep } from "./SidebarWorkingStep";
import { botPreview, waitingPreview } from "./sidebar-preview";
import { useBotUnread } from "./unread-notice";

export interface MenuState {
  botId: string;
  x: number;
  y: number;
}

/** What the list as a whole decides about one of its rows. */
export interface RowPlace {
  density: SidebarDensity;
  /** The row Tab reaches; the arrow keys move among the rest. */
  tabStop?: boolean;
  /** Its number while ⌘ is held. */
  shortcut?: number;
  /** The one Ctrl+Tab would open. */
  cycling?: boolean;
  /** Alt+arrows move it. */
  movable?: boolean;
  dragging?: boolean;
  drop?: BotDropPlace | null;
}

export interface BotRowProps extends RowPlace {
  bot: Bot;
  selected: boolean;
  deleting: boolean;
  mascotMotion: AppState["mascotMotion"];
  pendingQueued: AppState["pendingQueued"];
  instances: InstanceInfo[];
  liveCall: AppState["liveCall"];
  locale: string;
  dispatch: Dispatch<Action>;
  onMenu: (menu: MenuState) => void;
  renameRequest?: number;
}

export function botRowProps<State extends Pick<AppState, "activeView" | "selectedId" | "revealThread" | "deletingBots" | "mascotMotion" | "pendingQueued" | "instances" | "liveCall" | "config">>(
  state: State,
  dispatch: Dispatch<Action>,
  bot: Bot,
  place: RowPlace & Pick<BotRowProps, "onMenu" | "renameRequest">,
): BotRowProps {
  const selected = state.activeView === "chat" && state.selectedId === bot.id;
  return {
    ...place,
    bot,
    selected,
    deleting: state.deletingBots[bot.id] === true,
    mascotMotion: selected && state.mascotMotion?.botId === bot.id ? state.mascotMotion : null,
    pendingQueued: state.pendingQueued,
    instances: state.instances,
    liveCall: state.liveCall,
    locale: activeLocale(),
    dispatch,
  };
}

export function useVisibleMessages(bot: Bot): Message[] {
  const { messages, activeLeafId } = bot;
  return useMemo(() => visibleMessages({ messages, activeLeafId }), [messages, activeLeafId]);
}

/** The draft a closed chat keeps, for its row to show. */
export const botDraftId = (bot: Bot, selected: boolean) => (selected ? null : `bot:${bot.id}:${botOpensTo(bot)}`);

/** Everything a row or tile shows as marks, said in words. */
export function botStatusLabel(bot: Bot, status: ReturnType<typeof sidebarBotStatus>, { unread, onCall }: { unread: boolean; onCall: boolean }): string {
  return [
    bot.name,
    bot.title.trim(),
    onCall && t("call.live.badge"),
    status.waiting ? t("sidebar.preview.waiting") : status.working ? t("chat.activity.working")
      : status.teammateWait ? t("sidebar.preview.waitingOnTeammate") : status.queued && t("task.queued"),
    unread && t("task.unread"),
  ].filter(Boolean).join(" · ");
}

function BotDropLine({ place }: { place: BotDropPlace | null | undefined }) {
  if (!place) return null;
  return <span aria-hidden="true" className={cn("pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-accent", place === "before" ? "-top-0.5" : "-bottom-0.5")} />;
}

export const BotListItem = memo(function BotListItem(props: BotRowProps) {
  const advanced = useAdvancedMode();
  const { bot, selected, deleting, mascotMotion, pendingQueued, instances, liveCall, density, dispatch, onMenu, tabStop = true, shortcut, cycling, movable, dragging, drop } = props;
  const liveMedia = useLiveMedia();
  const [renaming, setRenaming] = useState(false);
  const [renameRequest, askRename] = useRenameRequest(props.renameRequest);
  const iconOnly = density === "icons";
  useEffect(() => { if (iconOnly) setRenaming(false); }, [iconOnly]);
  const simpleRow = !advanced && density === "comfortable";
  const railTile = iconOnly && !advanced;
  const avatarSize = iconOnly ? (railTile ? 36 : 40) : simpleRow ? 36 : 32;
  const tooltip = simpleRow ? botTooltip(bot, instances) : undefined;
  const visible = useVisibleMessages(bot);
  const last = lastNonReceipt(visible);
  const title = bot.title.trim();
  const draft = useDraftPreview(botDraftId(bot, selected));
  const status = sidebarBotStatus(bot, pendingQueued);
  const { waiting, working, teammateWait, queued } = status;
  const { unread, noticing } = useBotUnread(bot);
  const onCall = liveBadgeFor(bot.id, liveMedia, liveCall);
  const dot = advanced ? null : botDot(bot, status, unread && !shortcut);
  const endDot = simpleRow && !shortcut && asksForPerson(dot);
  const rowClass = cn(
    "flex w-full items-center rounded-xl text-left transition-colors duration-fast", ROW_REACH, SIMPLE_ROW_FOCUS,
    iconOnly
      ? railTile ? "h-13.5 justify-center" : "justify-center px-1 py-1"
      : simpleRow ? "gap-2.5 py-2 pl-2 pr-2 md:h-13.5 md:py-0"
        : "gap-2.5 py-1.5 pl-2 pr-9",
    !iconOnly && "max-md:rounded-2xl max-md:py-2.5",
    !iconOnly && shortcut && "pr-10",
    rowTone(selected),
    !advanced && rowSurface(selected),
    cycling && ROW_CYCLING,
  );
  const body = (
    <>
      <span className={cn("relative flex shrink-0", simpleRow && "-m-0.75")} title={iconOnly || simpleRow ? undefined : [bot.name, title].filter(Boolean).join(" · ")}>
        <BotAvatar
          bot={bot}
          state={stateForBot({ ...bot, messages: visible })}
          size={simpleRow ? avatarSize + 6 : avatarSize}
          motion={mascotMotion?.kind ?? "none"}
          motionKey={mascotMotion?.nonce ?? 0}
          resting={!working && !noticing && (mascotMotion?.kind ?? "none") === "none"}
        />
        {/* Bottom-left, clear of the status dots on the right and of the row's hover actions. */}
        {!simpleRow && <BotModelBadge bot={bot} instances={instances} avatarSize={avatarSize} />}
        {(iconOnly || !asksForPerson(dot)) && <StatusDot seat="avatar" state={dot} picture={hasPicture(bot)} />}
        {advanced && working && (
          <span
            data-testid="working-dot"
            className={cn(
              "absolute -right-0.5 -bottom-0.5 rounded-full border-2 border-panel bg-success",
              iconOnly ? "size-3" : "size-2.5",
            )}
          />
        )}
        {advanced && waiting && <span data-testid="waiting-dot" role="status" aria-label={t("sidebar.preview.waiting")} title={t("sidebar.preview.waiting")}
          className={cn("absolute -right-0.5 -bottom-0.5 flex items-center justify-center overflow-hidden rounded-full border-2 border-panel bg-warning font-black text-panel", iconOnly ? "size-5 text-lg" : "size-4 text-sm")}><span aria-hidden="true">!</span></span>}
        {advanced && teammateWait && <span data-testid="teammate-wait-dot" role="status" aria-label={t("sidebar.preview.waitingOnTeammate")} title={t("sidebar.preview.waitingOnTeammate")}
          className={cn("absolute -right-0.5 -bottom-0.5 rounded-full border-2 border-panel bg-accent", iconOnly ? "size-3" : "size-2.5")} />}
        {advanced && !teammateWait && !waiting && !working && queued && <span data-testid="queued-dot" role="status" aria-label={t("task.queued")} title={t("task.queued")}
          className={cn("absolute -right-0.5 -bottom-0.5 rounded-full border-2 border-panel bg-ink-secondary", iconOnly ? "size-3" : "size-2.5")} />}
        {onCall && iconOnly && <RailCallBadge />}
        {iconOnly && shortcut && <ShortcutKeycap number={shortcut} className="absolute -right-1.5 -top-1" />}
      </span>
      <div className={cn("min-w-0 flex-1", iconOnly ? "hidden" : "transition-opacity duration-base motion-reduce:transition-none starting:opacity-0", endDot && ROW_DOT_ROOM)}>
        <div className={cn("flex items-baseline justify-between gap-2", simpleRow && !shortcut && (endDot ? ROW_NAME_BY_DOT : "pr-7"))}>
          <span className={cn("flex min-w-0 grow items-center gap-1.5 truncate text-ink", simpleRow ? "text-lg font-medium leading-5" : "text-base font-semibold")}>
            {!simpleRow && bot.pinned && <Pin size={12} className="shrink-0 text-ink-secondary" />}
            <RenameTitle
              key={iconOnly ? "icons" : "expanded"}
              passive
              value={bot.name}
              editRequest={renameRequest}
              title={tooltip}
              onCommit={(name) => dispatch({ type: "updateBot", botId: bot.id, patch: { name } })}
              onEditingChange={setRenaming}
              className="truncate"
              inputClassName={cn("w-full rounded bg-inset px-1 py-0.5", simpleRow ? "text-lg font-medium" : "text-base font-semibold")}
            />
            {!simpleRow && title && !renaming && <SidebarBotRole role={title} />}
          </span>
          {onCall && !iconOnly && !renaming ? <SidebarCallTime startedAt={liveCall?.botId === bot.id ? liveCall.startedAt : null} /> : last && !renaming && (
            <span className={cn(
              "shrink-0 text-sm tabular-nums text-ink-secondary transition-opacity",
              // Phones show the time on every row; elsewhere only the selected row, until its actions appear.
              selected && !simpleRow ? "group-hover:opacity-0 group-focus-within:opacity-0 touch:opacity-0 max-md:touch:opacity-100" : "hidden max-md:inline",
            )}>
              {formatTime(last.at)}
            </span>
          )}
          {endDot && <StatusDot seat="row" state={dot} />}
        </div>
        <div className="flex items-center justify-between gap-2">
          {deleting ? (
            <span role="status" className="flex min-w-0 items-center gap-1.5 truncate text-base text-ink-secondary">
              <Loader2 size={12} className="shrink-0 animate-spin" />
              {t("sidebar.bot.deletingRow")}
            </span>
          ) : (
            <span className={cn("flex min-w-0 items-center gap-1.5 truncate", simpleRow ? "text-base" : "text-sm", waiting ? simpleRow ? "text-warning" : "font-semibold text-warning" : "text-ink-secondary")}>
              {working ? (
                <SidebarWorkingStep bot={bot} last={last} />
              ) : (
                <span dir="auto" className="truncate">{waiting ? waitingPreview(visible) : teammateWait ? t("sidebar.preview.waitingOnTeammate") : draft ? t("sidebar.preview.draft", { text: draft }) : queued ? t("task.queued") : botPreview(bot, visible, instances, advanced)}</span>
              )}
            </span>
          )}
          {simpleRow && <BotEngineMark bot={bot} instances={instances} className="ms-auto" />}
          {!simpleRow && unread && <span className="size-2 shrink-0 rounded-full bg-accent" aria-label={t("task.unreadMany")} />}
        </div>
        {simpleRow && <RowStatusText working={working} unread={unread} />}
      </div>
      {!iconOnly && shortcut && <ShortcutKeycap number={shortcut} className="absolute end-2 top-1/2 -translate-y-1/2" />}
    </>
  );
  const onSelect = (event: MouseEvent) => {
    if (renaming) return;
    const insideRenameInput = event.target instanceof HTMLInputElement;
    if (botListItemPointerIntent(event.type, insideRenameInput) === "select") {
      openBot(dispatch, bot);
    }
  };

  return (
    <>
    <div className={cn("group relative transition-opacity duration-base motion-reduce:transition-none", railTile && "mx-auto w-13.5", dragging && "opacity-50")} data-bot-drop={drop ?? undefined}><BotDropLine place={drop} />
      {/* Keep this wrapper mounted: replacing it remounts RenameTitle and leaves the row stuck in rename mode. */}
      <div
        role={renaming ? undefined : "button"}
        tabIndex={renaming ? undefined : tabStop ? 0 : -1}
        aria-label={!renaming && iconOnly ? (deleting ? t("sidebar.bot.deletingAria", { name: bot.name }) : botStatusLabel(bot, status, { unread, onCall })) : undefined}
        aria-busy={deleting || undefined} aria-keyshortcuts={movable ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
        aria-current={selected && !renaming ? "page" : undefined}
        data-sidebar-item={bot.id}
        data-sidebar-bot-row={bot.id}
        data-sidebar-peek={iconOnly ? "" : undefined}
        data-unread={unread ? "" : undefined}
        title={renaming ? undefined : tooltip}
        onClick={onSelect}
        onDoubleClick={iconOnly || deleting || renaming ? undefined : askRename}
        onKeyDown={(event) => {
          if (renaming || (event.key !== "Enter" && event.key !== " ")) return;
          event.preventDefault();
          openBot(dispatch, bot);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu({ botId: bot.id, x: event.clientX, y: event.clientY });
        }}
        className={rowClass}
      >
        {body}
      </div>
      {advanced && !renaming && iconOnly && unread && !shortcut && (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 size-2 rounded-full border border-panel bg-accent" />
      )}
      {!renaming && !deleting && !iconOnly && !shortcut && <>
        <button type="button" tabIndex={tabStop ? 0 : -1} data-bot-actions={bot.id} aria-label={t("sidebar.bot.actions", { name: bot.name })} title={t("sidebar.bot.actions", { name: bot.name })} aria-haspopup="menu" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); onMenu({ botId: bot.id, x: rect.left, y: rect.bottom }); }}
          className={cn("absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded text-ink-secondary hover:bg-fill-strong hover:text-ink", simpleRow && "right-2 top-1 translate-y-0 rounded-lg",
            selected && !simpleRow ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 max-md:pointer-events-auto max-md:opacity-70 touch:pointer-events-auto touch:opacity-70")}><MoreHorizontal size={15} /></button>
      </>}
      {deleting && iconOnly && (
        <span className="pointer-events-none absolute bottom-1 right-1 rounded-full bg-card p-1 text-ink-secondary">
          <Loader2 size={12} className="animate-spin" />
        </span>
      )}
    </div>
    {(advanced || !iconOnly) && <SidebarBotActivity bot={bot} rowThreadId={selected ? bot.threadId : botOpensTo(bot)} density={density} dispatch={dispatch} />}
    </>
  );
});
