import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import { createPortal } from "react-dom";
import { Archive, Bot as BotIcon, Check, Library, Loader2, Mail, MessageSquarePlus, Plus, Search, Users } from "lucide-react";
import { openBot, openThread } from "@/state/store";
import { useStoreRef } from "@/state/store-ref";
import { sameFields, useStoreDispatch, useStoreSelector } from "@/state/store-select";
import type { Bot, Group } from "@/state/store-types";
import type { LocaleKey } from "@/locales";
import { usePopoverDismiss } from "@/hooks/use-popover-dismiss";
import { cn } from "@/lib/cn";
import { localeMemo, t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { isSidebarToggle } from "@/lib/keyboard-shortcuts";
import { sidebarSectionAttention } from "@/lib/sidebar-attention";
import {
  BOT_CHATS_SECTION_ID,
  BOTS_SECTION_ID,
  CHANNELS_SECTION_ID,
  PINNED_SECTION_ID,
  TOOLS_SECTION_ID,
  sidebarSectionLabel,
} from "@/lib/sidebar-layout";
import { CHAT_MIN_WIDTH, pinnedCircles, setSidebarDensity, universalPins, unreadOnly, useSidebarDensity } from "@/lib/sidebar-preferences";
import { toast } from "@/lib/toast";
import { PHONE_LAYOUT, useMediaQuery } from "@/lib/use-media-query";
import { localizedTaskTitle } from "@/lib/task-title";
import { ArchivedBotsPanel, botConfirmProps, type BotConfirmKind } from "./ArchivedBotsPanel";
import { BotPeekCard, useSidebarPeek } from "./BotPeekCard";
import { Collapse } from "./Collapse";
import { openCommandPalette } from "./CommandPalette";
import { ConfirmDialog } from "./ConfirmDialog";
import { useDesktopCapabilities, windowFramed } from "./DesktopCapabilities";
import { GlassBar, GlassScrollFrame, GlassScroller } from "./GlassScrollFrame";
import { LiveCallPill } from "./LiveCallPill";
import { useMenuMotion } from "./MenuMotion";
import { CarriedTile, PinnedArea, PinnedBotCircle, PinnedGroupCircle } from "./PinnedCircles";
import { MIN_QUERY, SearchResults } from "./SearchResults";
import { ShortcutHint } from "./ShortcutHint";
import { sidebarBotActivityTasks } from "./SidebarBotActivity";
import { BotContextMenu } from "./SidebarBotMenu";
import { BotListItem, botRowProps, type MenuState } from "./SidebarBotRow";
import { useSidebarDrag } from "./SidebarDrag";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarInboxButton } from "./SidebarInboxButton";
import { GroupListItem, type RoomMenuState } from "./SidebarGroupRow";
import { SidebarNewChatPanel } from "./SidebarNewChatPanel";
import { NewRoomPanel } from "./SidebarNewRoomPanel";
import { SidebarPhoneBar } from "./SidebarPhoneBar";
import { SidebarProfileMenu } from "./SidebarProfileMenu";
import { SidebarResizeHandle, useSidebarWidth } from "./SidebarResizeHandle";
import { RoomContextMenu } from "./SidebarRoomMenu";
import { SidebarSectionHeader } from "./SidebarSectionHeader";
import { useSidebarSections } from "./SidebarSections";
import { SidebarRailSeparator, SimpleRailFooter } from "./SidebarSimpleRail";
import { PHONE_TOP_BUTTON, SIMPLE_TOP_BUTTON, SidebarSearchPill, SidebarSearchToggle } from "./SidebarSimpleTop";
import { SidebarUnreadPills } from "./SidebarUnreadPill";
import { archiveBot } from "./bot-archive";
import { useLocalPinOrderHandover, useMayMoveBots } from "./bot-order";
import { ELEVATED_CONTROL } from "./elevated";
import { TeamLibraryPanel } from "./lazy-screens";
import { MENU_SEPARATOR, MENU_SHEET, navigateMenu } from "./menu-recipe";
import { useUnpinMotion } from "./pin-motion";
import { roomDeleteCopy } from "./room-delete-copy";
import { sidebarItems } from "./sidebar-items";
import { sidebarListKeys, useChatCycle, useChatHistory, useNewRoomKey, useShortcutNumbers } from "./sidebar-keys";
import { sidebarState } from "./sidebar-state";
import { Button } from "./ui/Button";
import { iconButtonClass } from "./ui/IconButton";
import { MenuItem } from "./ui/MenuItem";
import { useRevealSelected } from "./use-reveal-selected";

const TOP_BUTTON = iconButtonClass("lg");
const RAIL_TOP_BUTTON = "flex size-11.5 shrink-0 items-center justify-center rounded-xl text-ink-secondary hover:bg-fill hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** The centre of macOS's traffic lights (14px tall) with the window's frame off, where the window puts them at 16,16. */
const MAC_TRAFFIC_LIGHT_CENTER_Y = 23;

const SECTION_LABEL_KEYS: Record<string, LocaleKey> = {
  [PINNED_SECTION_ID]: "sidebar.section.pinned",
  [CHANNELS_SECTION_ID]: "sidebar.section.channels",
  [BOT_CHATS_SECTION_ID]: "sidebar.section.botChats",
  [BOTS_SECTION_ID]: "sidebar.section.bots",
};

function sectionLabel(id: string): string {
  const key = SECTION_LABEL_KEYS[id];
  return key ? t(key) : sidebarSectionLabel(id);
}

/** A confirmation may span live fleet updates; never authorize from its snapshot. */
export function currentArchivableBot(bots: readonly Bot[], id: string): Bot | undefined {
  const active = bots.filter((candidate) => !candidate.hidden);
  if (active.length <= 1) return undefined;
  return active.find((candidate) => candidate.id === id);
}

export const Sidebar = localeMemo(function Sidebar({ open, onClose, collapseToIcons = false }: {
  open: boolean;
  onClose: () => void;
  collapseToIcons?: boolean;
}) {
  const state = useStoreSelector(sidebarState, sameFields), dispatch = useStoreDispatch(), store = useStoreRef();
  const { capabilities } = useDesktopCapabilities();
  const phone = useMediaQuery(PHONE_LAYOUT, false);
  const importReturnRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [confirm, setConfirm] = useState<{ kind: BotConfirmKind; bot: Bot } | null>(null);
  const cancelConfirm = useCallback(() => setConfirm(null), []);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [renameRequest, setRenameRequest] = useState<{ botId: string; nonce: number } | null>(null);
  const [roomMenu, setRoomMenu] = useState<RoomMenuState | null>(null);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  const deletingRoom = deletingRoomId ? state.groups.find((g) => g.id === deletingRoomId) : undefined;
  const [plusOpen, setPlusOpen] = useState(false);
  const plusMotion = useMenuMotion(plusOpen);
  const advanced = useAdvancedMode();
  const [newRoom, setNewRoom] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [teamLibraryOpen, setTeamLibraryOpen] = useState(false);
  const [teamInstallUrl, setTeamInstallUrl] = useState<string | null>(null);
  const [archivedBotsOpen, setArchivedBotsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const storedDensity = useSidebarDensity();
  const sidePanelOpen = state.sidePanel === "computer" || state.sidePanel === "inspector";
  const sizing = useSidebarWidth({ simple: !advanced, sidePanelOpen, sidebarRef });
  const cramped = useMediaQuery(`(max-width: ${sizing.width + CHAT_MIN_WIDTH - 1}px)`) && !phone;
  const density = collapseToIcons || cramped ? "icons" : storedDensity;
  const simple = !advanced && density !== "icons";
  const simpleDesk = simple && !phone;
  const rail = !advanced && density === "icons";
  const [searchOpen, setSearchOpen] = useState(false);
  const searchShown = searchOpen || query !== "";
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const closeSearch = () => { setSearchOpen(false); setQuery(""); searchToggleRef.current?.focus(); };
  const pinsAsTiles = pinnedCircles.use();
  const pinsStay = universalPins.use();
  const onlyUnread = unreadOnly.use();

  useEffect(() => {
    if (density === "icons") setQuery("");
  }, [density]);

  const showAvatars = (avatars: boolean) => {
    // In a window too narrow for its own width, the sidebar opens as wide as fits.
    if (!avatars && cramped) sizing.jumpTo(sizing.width);
    setSidebarDensity(avatars ? "icons" : "comfortable");
  };
  const toggleCollapsed = () => showAvatars(density !== "icons");
  useEffect(() => {
    if (collapseToIcons || phone) return;
    const onKey = (event: KeyboardEvent) => { if (isSidebarToggle(event)) { event.preventDefault(); toggleCollapsed(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [collapseToIcons, phone, density, cramped]);

  useEffect(() => {
    if (!open || confirm || deletingRoom) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose, confirm, deletingRoom]);

  const plusMenuRef = useRef<HTMLDivElement>(null);
  usePopoverDismiss(plusOpen, plusMenuRef, () => setPlusOpen(false));

  useEffect(() => window.ogb?.onPackageInstall?.((url) => {
    setTeamInstallUrl(url);
    setTeamLibraryOpen(true);
  }), []);

  const requestArchive = (bot: Bot) => {
    const current = currentArchivableBot(state.bots, bot.id);
    if (current) setConfirm({ kind: "archive", bot: current });
  };

  const archive = ({ id }: Pick<Bot, "id">) => {
    const bot = currentArchivableBot(state.bots, id);
    if (bot) void archiveBot(bot, { bots: state.bots, selectedId: state.selectedId, dispatch });
  };

  // A framed window holds macOS's traffic lights in its own bar; without the frame they sit in the top row's corner.
  const lights = capabilities.windowChrome === "mac-inset" && !windowFramed(capabilities);
  const draggableChrome = capabilities.windowChrome !== "native";
  // SAFETY: Electron's -webkit-app-region is not in React's CSSProperties type; the renderer accepts it as an inline
  // style.
  const windowDragStyle = draggableChrome
    ? ({ WebkitAppRegion: "drag" } as React.CSSProperties)
    : undefined;
  // SAFETY: interactive buttons must opt out of the draggable title-bar region.
  const windowNoDragStyle = draggableChrome
    ? ({ WebkitAppRegion: "no-drag" } as React.CSSProperties)
    : undefined;

  const q = query.trim().toLowerCase();
  const sections = useSidebarSections({ simple, rail, density, query: q, label: sectionLabel });
  const items = sidebarItems(state, { query: q, unreadOnly: onlyUnread, advanced });
  const { pins, bots, botChats, rooms } = items;
  const creating = state.botCreationPending && !q;
  const mayMoveBots = useMayMoveBots();
  const mayDrag = !phone && !q && !items.filtered;
  const movable = mayDrag && mayMoveBots ? items.saved : [];
  const { drag, onPointerDown, step, preview } = useSidebarDrag({
    sidebarRef, store, dispatch, items: { enabled: mayDrag, pins, movable }, announce: sections.announce, preview: (item) => <CarriedTile item={item} />,
  });
  useLocalPinOrderHandover();
  useUnpinMotion(listRef, pins.map((pin) => pin.id));
  const pinsInSection = !pinsAsTiles && !rail && !pinsStay;
  const openChat = (id: string) => {
    const bot = state.bots.find((candidate) => candidate.id === id);
    if (bot) openBot(dispatch, bot);
    else dispatch({ type: "select", id });
  };
  const openId = state.activeView === "chat" ? state.selectedId || null : null;
  const cyclingId = useChatCycle(sidebarRef, openId, openChat);
  useChatHistory(openId, (id) => state.bots.some((bot) => bot.id === id && !bot.hidden) || state.groups.some((group) => group.id === id), openChat);
  useNewRoomKey(() => setNewRoom(true));
  const shortcuts = useShortcutNumbers(sidebarRef);
  const { peek, handlers: peekHandlers } = useSidebarPeek(drag !== null || menu !== null || roomMenu !== null);
  const sectionOf = (id: string) => pins.some((pin) => pin.id === id) ? (pinsInSection ? PINNED_SECTION_ID : null)
    : rooms.some((group) => group.id === id) ? CHANNELS_SECTION_ID : botChats.some((group) => group.id === id) ? BOT_CHATS_SECTION_ID : BOTS_SECTION_ID;
  useRevealSelected(sidebarRef, openId, (id) => {
    const section = sectionOf(id);
    if (section && sections.collapsed(section)) sections.toggle(section);
  });
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const followFocus = (event: FocusEvent) => {
    const id = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-sidebar-item]")?.dataset.sidebarItem : undefined;
    if (id) setFocusedId(id);
  };
  const forgetFocus = (event: FocusEvent) => {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setFocusedId(null);
  };
  const naturalSectionIds = [
    ...(pins.length > 0 && pinsInSection ? [PINNED_SECTION_ID] : []),
    ...(rooms.length > 0 ? [CHANNELS_SECTION_ID] : []),
    ...(botChats.length > 0 ? [BOT_CHATS_SECTION_ID] : []),
    ...(bots.length > 0 || creating ? [BOTS_SECTION_ID] : []),
  ];
  const layout = sections.arrange(naturalSectionIds);
  const sectionIds = layout.sectionIds;
  const { interactive: layoutInteractive, collapsed: sectionCollapsed, toggle: toggleSection } = sections;
  const archivedBots = state.bots.filter((bot) => bot.hidden);
  const archivedEntry = { count: archivedBots.length, open: () => setArchivedBotsOpen(true) };
  const shownIds = [...(pinsInSection ? [] : pins), ...sectionIds.filter((id) => !sectionCollapsed(id)).flatMap((id): (Bot | Group)[] =>
    id === PINNED_SECTION_ID ? pins : id === CHANNELS_SECTION_ID ? rooms : id === BOT_CHATS_SECTION_ID ? botChats : bots)].map((item) => item.id);
  const tabStopId = [focusedId, openId].find((id) => id && shownIds.includes(id)) ?? shownIds[0];
  const place = (id: string) => ({
    density,
    tabStop: id === tabStopId,
    cycling: id === cyclingId,
    dragging: drag?.source.id === id && !drag.landing,
  });
  const target = drag?.landing ? null : drag?.target;
  const botRow = (bot: Bot) => botRowProps(state, dispatch, bot, {
    ...place(bot.id),
    onMenu: setMenu,
    renameRequest: renameRequest?.botId === bot.id ? renameRequest.nonce : 0,
    shortcut: shortcuts?.get(bot.id),
    movable: bot.pinned ? mayDrag && pins.length > 1 : movable.length > 1,
    drop: target?.zone === "row" && target.botId === bot.id ? target.place : null,
  });
  const groupRow = (group: Group) => ({ group, onMenu: setRoomMenu, ...place(group.id), movable: Boolean(group.pinned) && mayDrag && pins.length > 1 });
  const pinsColumn = rail || density === "icons" || !pinsAsTiles;
  const drawPin = (id: string) => {
    const item = pins.find((pin) => pin.id === id);
    if (!item) return null;
    if ("memberIds" in item) return pinsColumn ? <GroupListItem {...groupRow(item)} query={q} /> : <PinnedGroupCircle {...groupRow(item)} />;
    return pinsColumn ? <BotListItem {...botRow(item)} /> : <PinnedBotCircle {...botRow(item)} />;
  };
  const pinsArea = (
    <PinnedArea ids={pins.map((pin) => pin.id)} column={pinsColumn} drag={drag} enabled={mayDrag} followerRef={pinsStay ? undefined : listRef} draw={drawPin} />
  );
  const unreadShown = shownIds.filter((id) => (state.bots.find((bot) => bot.id === id) ?? state.groups.find((group) => group.id === id))?.unread).join(" ");
  const plusControl = (
    <div ref={plusMenuRef} className="contents">
    <button
      ref={importReturnRef}
      onClick={() => setPlusOpen((o) => !o)}
      aria-label={t("sidebar.newOrShare")}
      className={phone ? PHONE_TOP_BUTTON : rail || simple ? SIMPLE_TOP_BUTTON : cn(
        "flex items-center justify-center text-ink-secondary transition-colors hover:bg-fill hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        density === "icons" ? "size-11.5 shrink-0 rounded-xl" : "size-8 rounded-full",
      )}
      title={t("sidebar.newOrShare")}
    >
      <Plus size={phone || simple || density === "icons" ? 20 : 18} strokeWidth={phone ? 2 : 1.5} />
    </button>
    {plusMotion.shown && (
      <>
        <div role="menu" aria-label={t("sidebar.newOrShare")} onKeyDown={navigateMenu} className={cn(
          "absolute z-40 w-max min-w-50 overflow-hidden", MENU_SHEET,
          rail ? "bottom-0 left-full ml-4" : cn("top-full", advanced ? "mt-1" : "mt-1.5", density === "icons" ? "left-0" : "right-0"),
          plusMotion.className,
        )} {...plusMotion.exitProps}>
          {advanced && <MenuItem
            onClick={() => {
              setPlusOpen(false);
              setNewChatOpen(true);
            }}
            icon={<MessageSquarePlus size={16} />}
            label={t("sidebar.newChat.title")}
          />}
          <MenuItem
            onClick={() => { setPlusOpen(false); dispatch({ type: "newBot" }); }}
            icon={<BotIcon size={16} />}
            label={advanced ? t("sidebar.newBot") : t("sidebar.newBotSimple")}
            trailing={advanced && <ShortcutHint id="new-bot" />}
          />
          <MenuItem
            onClick={() => {
              setPlusOpen(false);
              setNewRoom(true);
            }}
            icon={<Users size={16} />}
            label={t("sidebar.newChannel.title")}
            trailing={advanced && <ShortcutHint id="new-room" />}
          />
          <MenuItem
            onClick={() => { setPlusOpen(false); setTeamLibraryOpen(true); }}
            icon={<Library size={16} />}
            label={t("sidebar.teamLibrary")}
          />
          {advanced && archivedBots.length > 0 && (
            <MenuItem
              onClick={() => {
                setPlusOpen(false);
                setArchivedBotsOpen(true);
              }}
              icon={<Archive size={16} />}
              label={t("sidebar.archived.title")}
              value={archivedBots.length}
            />
          )}
          <div role="separator" className={MENU_SEPARATOR} />
          <MenuItem
            role="menuitemcheckbox"
            aria-checked={onlyUnread}
            onClick={() => { setPlusOpen(false); unreadOnly.set(!onlyUnread); }}
            icon={<Mail size={16} />}
            label={t("sidebar.unread.only")}
            trailing={onlyUnread && <Check size={16} aria-hidden="true" />}
          />
        </div>
      </>
    )}
    </div>
  );

  return (
    <aside
      ref={sidebarRef}
      data-sidebar-root={!phone || open ? "" : undefined}
      tabIndex={-1}
      aria-label={t("sidebar.aria")}
      data-native-view-overlay
      data-sidebar
      {...peekHandlers}
      onPointerDown={(event) => onPointerDown(event)}
      onKeyDown={sidebarListKeys(sidebarRef, step)}
      onFocusCapture={followFocus}
      onBlurCapture={forgetFocus}
      onClick={(event) => {
        // The phone's list covers the whole screen: choosing the bot that is already open has to dismiss it too.
        if (phone && open && event.target instanceof Element && !(event.target instanceof HTMLInputElement) && event.target.closest("[data-sidebar-item]")) onClose();
      }}
      style={{ "--sidebar-width": `${sizing.width}px` } as CSSProperties}
      className={cn(
        "relative flex h-full shrink-0 flex-col border-r-[0.5px] border-edge bg-panel max-md:[--scroll-fade-surface:var(--color-app)]",
        sizing.resizing && !sizing.snapping ? "transition-none" : "transition-[width] duration-base ease-standard motion-reduce:transition-none",
        density === "icons" ? rail ? "w-22" : "w-20" : advanced ? "w-80 md:w-[var(--sidebar-width)]" : "w-70 md:w-[var(--sidebar-width)]",
        sidePanelOpen ? advanced ? "md:max-w-80" : "md:max-w-70" : "md:max-w-[calc(100vw-424px)]",
        // max-md: rather than an md: cancel: Tailwind v4 emits the native `translate`, and any value but `none` makes
        // this a containing block for its `fixed` descendants.
        "max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-full max-md:bg-app",
        "max-md:transition-transform max-md:duration-base",
        open ? "max-md:translate-x-0" : "max-md:-translate-x-full",
      )}
    >
      <GlassScrollFrame className="flex-1" fade>
      <GlassBar edge="top">
      <div
        data-sidebar-top-row
        className={cn(
          "flex items-center",
          density === "icons" ? "flex-col gap-1 px-2 pt-3.5 pb-1" : simpleDesk ? "relative h-15 items-start pl-4 pr-4 pt-3" : "relative pl-4 pr-2",
          density !== "icons" && !simpleDesk && !lights && "h-12 max-md:h-16",
        )}
        style={density !== "icons" && lights && !simpleDesk ? { ...windowDragStyle, height: MAC_TRAFFIC_LIGHT_CENTER_Y * 2 } : windowDragStyle}
      >
        {phone ? (
          <div className="shrink-0" style={windowNoDragStyle}><SidebarProfileMenu iconOnly circle /></div>
        ) : lights ? (
          // The traffic lights span 16-76px of the window; nothing clickable starts before 88px.
          <div aria-hidden="true" data-traffic-light-space className={density === "icons" ? "h-5 w-full" : "w-18 shrink-0"} />
        ) : null}
        {density !== "icons" && <div data-sidebar-top-slot className="min-w-0 flex-1" />}
        {!rail && <div
          data-sidebar-top-buttons
          className={cn("relative flex shrink-0 items-center", density === "icons" ? "flex-col gap-1" : simpleDesk ? "gap-2.5" : simple ? "gap-1 pl-0.5" : "ml-0.5 gap-0.5")}
          style={windowNoDragStyle}
        >
          {phone ? <SidebarInboxButton className={PHONE_TOP_BUTTON} /> : density === "icons" ? <SidebarInboxButton size={20} className={RAIL_TOP_BUTTON} /> : <SidebarInboxButton size={simple ? 18 : 16} className={simple ? SIMPLE_TOP_BUTTON : TOP_BUTTON} />}
          {simpleDesk && <SidebarSearchToggle ref={searchToggleRef} open={searchShown} onToggle={() => (searchShown ? closeSearch() : setSearchOpen(true))} />}
          {density === "icons" && <button
            type="button"
            onClick={openCommandPalette}
            aria-label={t("sidebar.searchAria")}
            title={t("sidebar.searchAria")}
            className={RAIL_TOP_BUTTON}
          >
            <Search size={20} strokeWidth={1.5} />
          </button>}
          {plusControl}
        </div>}
      </div>

      {phone ? null : simple ? searchShown && <SidebarSearchPill query={query} onQuery={setQuery} onClose={closeSearch} /> : <div className={cn("pt-1 pb-3", density === "icons" ? "hidden" : "px-3")}>
        <div className={cn("flex h-8 items-center gap-2 rounded-full px-3 focus-within:ring-focus", ELEVATED_CONTROL)}>
          <Search size={15} className="shrink-0 text-ink-secondary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            placeholder={t("sidebar.search")}
            aria-label={t("sidebar.searchAria")}
            className="w-full bg-transparent text-base text-ink placeholder:text-ink-tertiary focus:outline-none"
          />
        </div>
      </div>}
      {pinsStay && (
        <div
          data-sidebar-universal-pins=""
          // vh, not %: a percentage has no height to resolve against inside the glass head.
          className={cn("max-h-[min(40vh,280px)] shrink-0 overflow-y-auto", simpleDesk ? "px-3" : "px-2", pins.length > 0 && "border-b border-hairline/40 pt-1")}
        >
          {pinsArea}
        </div>
      )}

      </GlassBar>

      {!collapseToIcons && !phone && <SidebarResizeHandle sizing={sizing} sidebarRef={sidebarRef} avatars={density === "icons"} avatarsWidth={rail ? 88 : 80}
        onAvatars={showAvatars} style={windowNoDragStyle} />}

      <div className="relative flex min-h-0 flex-1 flex-col">
      <GlassScroller data-sidebar-scroll="" className={rail ? "[scrollbar-gutter:stable_both-edges]" : simpleDesk ? "px-3" : "px-2"}>
        <div className={cn(simpleDesk ? "pb-6 pt-1" : !advanced && "pb-2 pt-2")}>
          {!pinsStay && !(pinsInSection && pins.length > 0) && pinsArea}
          <div
            ref={listRef}
            data-sidebar-list=""
            className={cn("flex flex-col rounded-xl transition-colors duration-fast", simpleDesk ? "gap-2.5" : advanced ? "gap-0.5" : "gap-1", target?.zone === "list" && "bg-fill")}
          >
          {rail && !pinsStay && pins.length > 0 && sectionIds.length > 0 && <SidebarRailSeparator wide />}
          {items.empty && q && q.length < MIN_QUERY && (
            <div className="px-3 py-6 text-center text-base text-ink-secondary">{t("sidebar.noMatch", { query })}</div>
          )}
          {items.empty && items.filtered && density !== "icons" && (
            <div className="flex flex-col items-center gap-3 px-3 py-6 text-center text-base text-ink-secondary">
              {t("sidebar.unread.none")}
              <Button onClick={() => unreadOnly.set(false)}>{t("sidebar.unread.showAll")}</Button>
            </div>
          )}
          {sectionIds.map((id, index) => {
            const pinned = id === PINNED_SECTION_ID;
            const sectionGroupItems = pinned ? pins.filter((pin): pin is Group => "memberIds" in pin) : id === CHANNELS_SECTION_ID ? rooms : id === BOT_CHATS_SECTION_ID ? botChats : [];
            const sectionBotItems = pinned ? pins.filter((pin): pin is Bot => !("memberIds" in pin)) : id === BOTS_SECTION_ID ? bots : [];
            const headless = simple && id === BOTS_SECTION_ID && index === 0;
            const collapsed = !headless && sectionCollapsed(id);
            const queued = collapsed ? sectionBotItems.flatMap((bot) =>
              sidebarBotActivityTasks(bot, state.pendingQueued).filter((task) => task.queued).map((task) => `${bot.name}: ${localizedTaskTitle(task.title)}`)) : [];
            const count = sectionBotItems.length + sectionGroupItems.length;
            const attention = collapsed
              ? sidebarSectionAttention(sectionBotItems, sectionGroupItems)
              : undefined;
            return (
              <div
                key={id}
                data-sidebar-section-id={id}
                {...layout.zone(id)}
                className={cn(
                  "flex flex-col",
                  advanced ? "gap-0.5" : "gap-1",
                  density !== "icons" && index > 0 && !simple && "pt-3",
                )}
              >
                {rail && index > 0 && <SidebarRailSeparator />}
                {layout.dropLine(id, "before")}
                {density !== "icons" && !headless && (
                  <SidebarSectionHeader
                    name={sectionLabel(id)}
                    line={simple}
                    collapsed={collapsed}
                    attention={attention}
                    count={count}
                    onToggle={layoutInteractive ? () => toggleSection(id) : undefined}
                    {...layout.header(id)}
                  />
                )}
                {collapsed && queued.length > 0 && <Button onClick={() => toggleSection(id)}
                  title={`${t("task.queued")} · ${queued.join(", ")}`} aria-label={`${t("sidebar.section.expand", { name: sectionLabel(id) })} · ${t("task.queued")} · ${queued.join(", ")}`}
                  className="mx-3 mb-1 self-start">{t("task.queued")} · {queued.length}</Button>}
                <Collapse open={!collapsed} className={cn("flex flex-col", advanced ? "gap-0.5" : "gap-1")}>
                  {pinned ? pinsArea : <>
                    {sectionGroupItems.map((group) => <GroupListItem key={group.id} {...groupRow(group)} query={q} />)}
                    {creating && id === BOTS_SECTION_ID && <CreatingBotRow iconOnly={density === "icons"} />}
                    {sectionBotItems.map((bot) => <BotListItem key={bot.id} {...botRow(bot)} />)}
                  </>}
                </Collapse>
                {layout.dropLine(id, "after")}
              </div>
            );
          })}
          <SearchResults query={query} onLanded={() => { setQuery(""); setSearchOpen(false); }} />
          </div>
        </div>
      </GlassScroller>
      <SidebarUnreadPills rootRef={sidebarRef} unread={unreadShown} arrowOnly={density === "icons"} />
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {sections.announcement}
      </p>

      <GlassBar edge="bottom">
      <LiveCallPill
        currentBotId={state.activeView === "chat" ? state.selectedId : null}
        onOpen={(botId, threadId) => openThread(dispatch, { botId, threadId }, state)}
        iconOnly={density === "icons"}
      />

      {rail ? <SimpleRailFooter plus={plusControl} archived={archivedEntry} /> : phone ? <SidebarPhoneBar query={query} onQuery={setQuery} /> : <SidebarFooter density={density} simple={simpleDesk} archived={archivedEntry} toolsCollapsed={sectionCollapsed(TOOLS_SECTION_ID)} onToggleTools={layoutInteractive ? () => toggleSection(TOOLS_SECTION_ID) : undefined} />}
      </GlassBar>
      </GlassScrollFrame>

      <BotContextMenu
          menu={menu}
          onClose={() => setMenu(null)}
          onArchive={requestArchive}
          onDelete={(bot) => setConfirm({ kind: "delete", bot })}
          onRename={(botId) => setRenameRequest((current) => ({ botId, nonce: (current?.nonce ?? 0) + 1 }))}
        />
      <ConfirmDialog {...botConfirmProps(confirm, { archive: (bot) => { setConfirm(null); archive(bot); }, remove: (bot) => { setConfirm(null); dispatch({ type: "deleteBot", botId: bot.id }); } })}
        onCancel={cancelConfirm} returnFocusRef={sidebarRef} />
      <RoomContextMenu
          menu={roomMenu}
          onClose={() => setRoomMenu(null)}
          onDelete={(groupId) => {
            sidebarRef.current?.focus();
            setDeletingRoomId(groupId);
          }}
        />
      <ConfirmDialog
        open={deletingRoom !== undefined}
        {...roomDeleteCopy(deletingRoom ?? { name: "" })}
        returnFocusRef={sidebarRef}
        onCancel={() => setDeletingRoomId(null)}
        onConfirm={() => {
          // Read the room from live state: it may have been removed while the dialog was open.
          const groupId = deletingRoom?.id;
          setDeletingRoomId(null);
          if (groupId) dispatch({ type: "deleteGroup", groupId });
        }}
      />
      {preview}
      <BotPeekCard peek={peek} />
      {newRoom && <NewRoomPanel onClose={() => setNewRoom(false)} />}
      {/* Portaled: below md the sidebar's translate makes it the containing block for fixed children. */}
      {newChatOpen && createPortal(
        <SidebarNewChatPanel
          anchor={sidebarRef.current}
          style={windowNoDragStyle}
          onClose={() => setNewChatOpen(false)}
          onNewBot={() => { setNewChatOpen(false); dispatch({ type: "newBot" }); }}
          onNewGroup={() => { setNewChatOpen(false); setNewRoom(true); }}
        />,
        document.body,
      )}
      {archivedBotsOpen && (
        <ArchivedBotsPanel
          bots={archivedBots}
          onClose={() => setArchivedBotsOpen(false)}
        />
      )}
      {teamLibraryOpen && (
        <TeamLibraryPanel
          returnFocusRef={importReturnRef}
          initialUrl={teamInstallUrl ?? undefined}
          onClose={() => {
            setTeamLibraryOpen(false);
            setTeamInstallUrl(null);
          }}
          onImported={(result) => {
            setTeamLibraryOpen(false);
            setTeamInstallUrl(null);
            toast({
              text:
                (result.members === 0 && result.presets
                  ? t("sidebar.presetsImported", { count: result.presets })
                  : result.members === 1
                  ? t("sidebar.teamImportedOne")
                  : t("sidebar.teamImportedMany", { count: result.members })) +
                (result.connections ? ` · ${t("sidebar.connectionsToFinish", { count: result.connections })}` : ""),
            });
          }}
        />
      )}
    </aside>
  );
});

function CreatingBotRow({ iconOnly }: { iconOnly: boolean }) {
  return (
    <div role="status" data-sidebar-creating-bot="" className={cn("flex h-13.5 items-center gap-2.5 rounded-xl px-2 text-lg text-ink opacity-55", iconOnly && "justify-center")}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-fill"><Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /></span>
      <span className={iconOnly ? "sr-only" : "truncate"}>{t("sidebar.bot.creating")}</span>
    </div>
  );
}
