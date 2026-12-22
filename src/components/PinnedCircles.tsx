import { memo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { useRenameRequest } from "@/hooks/use-rename-request";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useLiveMedia } from "@/lib/live-call-media";
import { stateForBot } from "@/lib/mascot";
import { pinGridMaxWidth } from "@/lib/sidebar-drag";
import type { SidebarDrag } from "@/lib/sidebar-drag-session";
import { openBot } from "@/state/store";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import type { Bot, Group } from "@/state/store-types";
import { BotAvatar } from "./Avatar";
import { liveBadgeFor } from "./LiveCallPill";
import { RenameTitle } from "./RenameTitle";
import { sidebarBotStatus } from "./SidebarBotActivity";
import { botStatusLabel, useVisibleMessages, type BotRowProps } from "./SidebarBotRow";
import { RailCallBadge } from "./SidebarCallTime";
import { pinsDuringDrag } from "./SidebarDrag";
import { useGroupMembers, type GroupRowPlace, type RoomMenuState } from "./SidebarGroupRow";
import { ROW_CYCLING, ShortcutKeycap, StatusDot, botDot, hasPicture, rowSurface, rowTone } from "./SidebarRowMarkers";
import { SIMPLE_ROW_FOCUS } from "./SidebarSimpleTop";
import { StackedMascots } from "./StackedMascots";
import { usePinMotion } from "./pin-motion";
import { useBotUnread } from "./unread-notice";

const AVATAR = 60;
const TILE = "flex w-full min-w-0 flex-col items-center gap-1.5 px-2 pb-1 pt-1.5 text-center";
const TILE_HEIGHT = "h-23";
const TILE_NAME = "w-full truncate text-center text-sm text-ink";

type TileProps = {
  id: string;
  name: string;
  label: string;
  avatar: ReactNode;
  /** Dots and badges over the avatar. */
  marks?: ReactNode;
  selected: boolean;
  unread: boolean;
  busy?: boolean;
  tabStop?: boolean;
  cycling?: boolean;
  movable?: boolean;
  renameRequest?: number;
  onOpen: () => void;
  onRename: (name: string) => void;
  onMenu: (at: { x: number; y: number }) => void;
  "data-sidebar-bot-row"?: string;
  "data-sidebar-group-row"?: string;
};

/** A pinned bot or room: its avatar over its name. */
function PinTile({ id, name, label, avatar, marks, selected, unread, busy, tabStop = true, cycling, movable, renameRequest: outside, onOpen, onRename, onMenu, ...row }: TileProps) {
  const [renaming, setRenaming] = useState(false);
  const [renameRequest, askRename] = useRenameRequest(outside);
  return (
    <div
      {...row}
      role={renaming ? undefined : "button"}
      tabIndex={renaming ? undefined : tabStop ? 0 : -1}
      data-sidebar-item={id}
      data-sidebar-pinned-circle={id}
      data-sidebar-peek={renaming ? undefined : ""}
      data-unread={unread ? "" : undefined}
      aria-label={renaming ? undefined : label}
      aria-busy={busy || undefined}
      aria-current={selected && !renaming ? "page" : undefined}
      aria-keyshortcuts={movable ? "Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight" : undefined}
      onClick={(event: MouseEvent) => { if (!renaming && !(event.target instanceof HTMLInputElement)) onOpen(); }}
      onDoubleClick={renaming || busy ? undefined : askRename}
      onKeyDown={(event: KeyboardEvent) => {
        if (renaming || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onOpen();
      }}
      onContextMenu={(event: MouseEvent) => {
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY });
      }}
      className={cn(
        TILE, TILE_HEIGHT, "relative isolate select-none rounded-xl transition-colors duration-fast before:absolute before:-inset-x-0.5 before:-inset-y-1.5 before:-z-1",
        SIMPLE_ROW_FOCUS, rowTone(selected), rowSurface(selected), cycling && ROW_CYCLING,
      )}
    >
      <span className="relative flex shrink-0">
        {avatar}
        {marks}
      </span>
      <RenameTitle passive value={name} editRequest={renameRequest} onCommit={onRename} onEditingChange={setRenaming} className={TILE_NAME} inputClassName="w-full rounded bg-inset text-center text-sm" />
    </div>
  );
}

export const PinnedBotCircle = memo(function PinnedBotCircle({ bot, selected, deleting, mascotMotion, pendingQueued, liveCall, dispatch, onMenu, tabStop, shortcut, cycling, movable, renameRequest }: BotRowProps) {
  const visible = useVisibleMessages(bot);
  const status = sidebarBotStatus(bot, pendingQueued);
  const { unread, noticing } = useBotUnread(bot);
  const onCall = liveBadgeFor(bot.id, useLiveMedia(), liveCall);
  return (
    <PinTile
      id={bot.id}
      data-sidebar-bot-row={bot.id}
      name={bot.name}
      label={deleting ? t("sidebar.bot.deletingAria", { name: bot.name }) : botStatusLabel(bot, status, { unread, onCall })}
      selected={selected}
      unread={unread}
      busy={deleting}
      tabStop={tabStop}
      cycling={cycling}
      movable={movable}
      renameRequest={renameRequest}
      onOpen={() => openBot(dispatch, bot)}
      onRename={(name) => dispatch({ type: "updateBot", botId: bot.id, patch: { name } })}
      onMenu={(at) => onMenu({ botId: bot.id, ...at })}
      avatar={(
        <span className={cn("flex", deleting && "opacity-50")}>
          <BotAvatar
            bot={bot}
            state={stateForBot({ ...bot, messages: visible })}
            size={AVATAR}
            motion={mascotMotion?.kind ?? "none"}
            motionKey={mascotMotion?.nonce ?? 0}
            resting={!status.working && !noticing && (mascotMotion?.kind ?? "none") === "none"}
          />
        </span>
      )}
      marks={<>
        <StatusDot seat="tile" state={botDot(bot, status, unread && !shortcut)} picture={hasPicture(bot)} />
        {onCall && !shortcut && <RailCallBadge />}
        {shortcut && <ShortcutKeycap number={shortcut} className="absolute -right-1.5 -top-1" />}
      </>}
    />
  );
});

export const PinnedGroupCircle = memo(function PinnedGroupCircle({ group, onMenu, tabStop, cycling, movable }: Omit<GroupRowPlace, "density" | "dragging"> & {
  group: Group;
  onMenu: (menu: RoomMenuState) => void;
}) {
  const dispatch = useStoreDispatch();
  const selected = useStoreSelector((s) => s.activeView === "chat" && s.selectedId === group.id);
  const members = useGroupMembers(group);
  return (
    <PinTile
      id={group.id}
      data-sidebar-group-row={group.id}
      name={group.name}
      label={[group.name, group.unread && t("task.unread")].filter(Boolean).join(" · ")}
      selected={selected}
      unread={group.unread}
      tabStop={tabStop}
      cycling={cycling}
      movable={movable}
      onOpen={() => dispatch({ type: "select", id: group.id })}
      onRename={(name) => dispatch({ type: "patchGroup", groupId: group.id, patch: { name } })}
      onMenu={(at) => onMenu({ groupId: group.id, ...at })}
      avatar={<StackedMascots members={members} size="tile" live />}
      marks={<StatusDot seat="tile" state={group.unread ? "unread" : null} />}
    />
  );
});

/** What a drag carries: the tile, still. */
export function CarriedTile({ item }: { item: Bot | Group }) {
  return (
    <div className={TILE}>
      {"memberIds" in item ? <CarriedGroupAvatar group={item} /> : <BotAvatar bot={item} state="idle" size={AVATAR} animated={false} />}
      <span className={TILE_NAME}>{item.name}</span>
    </div>
  );
}

function CarriedGroupAvatar({ group }: { group: Group }) {
  return <StackedMascots members={useGroupMembers(group)} size="tile" />;
}

/** Everything pinned, above the list: a grid of tiles, or one column in the rail and in the list of rows. Empty, it opens
 * a place to drop a dragged row in. */
export function PinnedArea({ ids, column = false, drag, enabled, followerRef, draw }: {
  ids: string[];
  column?: boolean;
  drag: SidebarDrag | null;
  /** A drag may start or end here. */
  enabled: boolean;
  /** What stands right under the pins and moves with their height. */
  followerRef?: RefObject<HTMLElement | null>;
  draw: (id: string) => ReactNode;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const order = pinsDuringDrag(ids, drag);
  const held = drag && order.includes(drag.source.id) ? drag.source.id : null;
  const over = drag?.target?.zone === "pins" && !drag.landing;
  usePinMotion({ areaRef, gridRef, followerRef, order, held });
  if (ids.length === 0) {
    return (
      <div ref={areaRef} data-sidebar-pin-area="">
        {enabled && <PinDropZone open={drag?.source.from === "list" && !drag.landing} over={over} column={column} />}
      </div>
    );
  }
  return (
    <div ref={areaRef} data-sidebar-pin-area="" className={column ? undefined : "pb-3"}>
      <div
        data-sidebar-pins={column ? "column" : "grid"}
        role="group"
        aria-label={t("sidebar.section.pinnedBots")}
        className={cn("rounded-xl transition-colors duration-fast", !column && "py-1.5", over && "bg-fill")}
      >
        <div
          ref={gridRef}
          data-pin-grid={column ? undefined : ""}
          className={cn("relative", column ? "flex flex-col gap-1" : "mx-auto grid grid-cols-[repeat(auto-fit,minmax(80px,1fr))] gap-x-1 gap-y-3")}
          style={column ? undefined : { maxWidth: pinGridMaxWidth(order.length) }}
        >
          {order.map((id) => (
            <div key={id} data-pin={id} className={cn("min-w-0", id === held && "invisible")}>
              {ids.includes(id) ? draw(id) : <div className={column ? "h-13.5" : TILE_HEIGHT} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PinDropZone({ open, over, column }: { open: boolean; over: boolean; column: boolean }) {
  return (
    <div
      inert={!open}
      className={cn("grid grid-cols-1 transition-[grid-template-rows] duration-panel ease-panel motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="pb-3">
          <div
            data-sidebar-pins={open ? "empty" : undefined}
            role="group"
            aria-label={t("sidebar.drag.zone")}
            className={cn(
              "flex h-26 items-center justify-center rounded-xl border border-dashed border-ink/24 px-2 text-center text-lg text-ink-secondary transition-[opacity,background-color] motion-reduce:transition-none",
              open ? "opacity-100 duration-panel ease-standard" : "opacity-0 duration-menu", over && "bg-fill",
            )}
          >
            {column ? t("sidebar.bot.pin") : t("sidebar.drag.here")}
          </div>
        </div>
      </div>
    </div>
  );
}
