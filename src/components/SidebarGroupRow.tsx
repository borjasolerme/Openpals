import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { formatTime } from "@/state/store";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import type { Bot, Group } from "@/state/store-types";
import { useRenameRequest } from "@/hooks/use-rename-request";
import { cn } from "@/lib/cn";
import { useDraftPreview } from "@/lib/drafts";
import { sameDrawnBots } from "@/lib/drawn-bots";
import { localeMemo, t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { searchMatchesThreads, useSearchDisclosure } from "@/lib/search-disclosure";
import { RenameTitle } from "./RenameTitle";
import type { RowPlace } from "./SidebarBotRow";
import { GroupThreadList } from "./SidebarGroupThreadList";
import { ROW_CYCLING, ROW_DOT_ROOM, ROW_NAME_BY_DOT, ROW_REACH, RowStatusText, StatusDot, rowSurface, rowTone } from "./SidebarRowMarkers";
import { SIMPLE_ROW_FOCUS } from "./SidebarSimpleTop";
import { StackedMascots } from "./StackedMascots";
import { groupPreview } from "./sidebar-preview";

export type RoomMenuState = { groupId: string; x: number; y: number };

export type GroupRowPlace = Pick<RowPlace, "density" | "tabStop" | "cycling" | "movable" | "dragging">;

export const groupDraftId = (group: Group, selected: boolean) => (selected ? null : `group:${group.id}:${group.threadId}`);

/** The room's bots, in its own order. */
export function useGroupMembers(group: Group): Bot[] {
  const bots = useStoreSelector((s) => s.bots, sameDrawnBots);
  return useMemo(() => group.memberIds.flatMap((id) => bots.find((bot) => bot.id === id) ?? []), [bots, group.memberIds]);
}

export const GroupListItem = localeMemo(function GroupListItem({
  group,
  density,
  query = "",
  onMenu,
  tabStop = true,
  cycling,
  movable,
  dragging,
}: GroupRowPlace & {
  group: Group;
  query?: string;
  onMenu: (menu: RoomMenuState) => void;
}) {
  const dispatch = useStoreDispatch();
  const { bots, instances } = useStoreSelector((s) => ({ bots: s.bots, instances: s.instances }), (a, b) => sameDrawnBots(a.bots, b.bots) && a.instances === b.instances);
  const advanced = useAdvancedMode();
  const selected = useStoreSelector((s) => s.activeView === "chat" && s.selectedId === group.id);
  const [threadsOpen, setThreadsOpen] = useSearchDisclosure(`group:${group.id}`, query ?? "", searchMatchesThreads(query ?? "", group.tasks), selected);
  const wasSelected = useRef(selected);
  useEffect(() => {
    if (selected && !wasSelected.current) setThreadsOpen(true);
    wasSelected.current = selected;
  }, [selected]);
  const hasThreadList = (group.tasks?.length ?? 1) > 1 || Boolean(query);
  const expanded = !group.dm && threadsOpen && density !== "icons" && hasThreadList;
  const simpleRow = !advanced && density === "comfortable";
  const railTile = !advanced && density === "icons";
  const roomBusy = Boolean(group.busyBotId) || Boolean(group.working);
  const members = useGroupMembers(group);
  const [renaming, setRenaming] = useState(false);
  const [renameRequest, askRename] = useRenameRequest();
  const draft = useDraftPreview(groupDraftId(group, selected));
  const last = group.messages.at(-1);
  const endDot = simpleRow && !expanded && group.unread;
  return (
    <>
    <div className={cn("group relative transition-opacity duration-base motion-reduce:transition-none", railTile && "mx-auto w-13.5", dragging && "opacity-50")}>
    <div
      role={renaming ? undefined : "button"}
      data-sidebar-item={group.id}
      data-sidebar-group-row={group.id}
      data-sidebar-peek={density === "icons" ? "" : undefined}
      data-unread={group.unread ? "" : undefined}
      tabIndex={renaming ? undefined : tabStop ? 0 : -1}
      aria-keyshortcuts={movable ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
      aria-current={selected && !expanded ? "page" : undefined}
      onClick={() => { if (!renaming) dispatch({ type: "select", id: group.id }); }}
      onDoubleClick={density === "icons" || renaming ? undefined : askRename}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu({ groupId: group.id, x: e.clientX, y: e.clientY });
      }}
      onKeyDown={(e) => {
        if (renaming) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          dispatch({ type: "select", id: group.id });
          return;
        }
        // The ContextMenu key's native event carries no useful coordinates.
        if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        onMenu({ groupId: group.id, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
      }}
      className={cn(
        "flex w-full items-center rounded-xl text-left", ROW_REACH, SIMPLE_ROW_FOCUS,
        density === "icons" ? (railTile ? "h-13.5 justify-center" : "justify-center px-1 py-1.5") : simpleRow
          ? cn("gap-2.5 py-2 pr-2 group-hover:pr-9 group-focus-within:pr-9 max-md:pr-9 touch:pr-9 md:h-13.5 md:py-0", !group.dm && hasThreadList ? "pl-6" : "pl-2") : "gap-2 py-1.5 pl-6 pr-9",
        rowTone(selected && !expanded),
        railTile && rowSurface(selected),
        cycling && ROW_CYCLING,
      )}
      aria-label={density === "icons" ? [group.name, group.unread && t("task.unread")].filter(Boolean).join(" · ") : undefined}
    >
      <span className="relative flex shrink-0">
        <StackedMascots live members={members} size={simpleRow || railTile ? "large" : density === "icons" ? "icon" : "small"} />
        {railTile && <StatusDot seat="avatar" state={group.unread ? "unread" : null} />}
      </span>
      <div className={cn("min-w-0 flex-1", density === "icons" && "hidden", endDot && cn(ROW_DOT_ROOM, "group-hover:me-0 group-focus-within:me-0"))}>
        <div className={cn("flex items-baseline justify-between gap-2", simpleRow && (endDot ? ROW_NAME_BY_DOT : "pr-7"))}>
          <span className={cn("truncate text-lg text-ink", simpleRow ? "font-medium leading-5" : "font-semibold")}>
            <RenameTitle passive value={group.name} editRequest={renameRequest} onCommit={(name) => dispatch({ type: "patchGroup", groupId: group.id, patch: { name } })}
              onEditingChange={setRenaming} inputClassName="w-full rounded bg-inset px-1 py-0.5 text-lg font-medium" />
          </span>
          {advanced && selected && last && !expanded && <span className="shrink-0 text-xs text-ink-secondary">{formatTime(last.at)}</span>}
          {!simpleRow && expanded && group.unread && <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-label={t("task.unreadMany")} />}
          {endDot && <StatusDot seat="row" state="unread" />}
        </div>
        {!expanded && <div className="flex items-center justify-between gap-2">
          <span className={cn("truncate text-ink-secondary", simpleRow ? "text-base" : "text-xs")}>{draft ? t("sidebar.preview.draft", { text: draft }) : group.description || groupPreview(group, bots, instances, advanced)}</span>
          {!simpleRow && group.unread && <span className="size-2 shrink-0 rounded-full bg-accent" />}
        </div>}
        {simpleRow && <RowStatusText unread={group.unread} />}
      </div>
      {advanced && density === "icons" && group.unread && (
        <span className="absolute bottom-1.5 right-1.5 size-2 rounded-full border border-panel bg-accent" />
      )}
    </div>
    {!group.dm && density !== "icons" && hasThreadList && <button type="button" aria-label={t(expanded ? "task.collapseNamed" : "task.expandNamed", { name: group.name })} aria-expanded={expanded}
      tabIndex={tabStop ? 0 : -1} onClick={() => setThreadsOpen((open) => !open)} className="absolute left-0.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-ink-secondary outline-none hover:text-ink focus-visible:ring-1 focus-visible:ring-accent/60">
      <ChevronRight aria-hidden="true" size={12} className={cn("transition-transform", expanded && "rotate-90")} />
    </button>}
    {!group.dm && density !== "icons" && <button type="button" tabIndex={tabStop ? 0 : -1} disabled={roomBusy} aria-label={t("task.newShort")} title={t(roomBusy ? "task.newBusy" : "task.newShort")}
      onClick={() => { setThreadsOpen(true); dispatch({ type: "newGroupTask", groupId: group.id }); }}
      className="pointer-events-none absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded text-ink-secondary opacity-0 hover:bg-fill-strong hover:text-ink disabled:opacity-40 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 max-md:pointer-events-auto max-md:opacity-70 touch:pointer-events-auto touch:opacity-70 touch:disabled:opacity-40"><Plus size={14} /></button>}
    </div>
    {expanded && <GroupThreadList group={group} selected={selected} query={group.name.toLowerCase().includes(query.toLowerCase()) ? "" : query} />}
    </>
  );
});
