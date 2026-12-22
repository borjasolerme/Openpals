import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronRight, FileText, Folder, MessagesSquare } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { BOT_PANEL_ID } from "@/lib/side-panel";
import { responderShortLabel } from "@/lib/room-responder";
import { SIDEBAR_INLINE, useMediaQuery } from "@/lib/use-media-query";
import type { LocaleKey } from "@/locales";
import { useStore } from "@/state/store";
import type { Bot, Group } from "@/state/store-types";
import { BotAvatar } from "../Avatar";
import { LibraryList } from "../LibraryList";
import { useBulletinEditor } from "../RoomBulletin";
import { RoomMoreMenu } from "../RoomMoreMenu";
import { RoomWorkingFolder, roomWorkingFolder } from "../RoomWorkingFolder";
import { buttonCls, Card, ColRow, NavRow, rowCls, RowIcon, RowText } from "../bot-panel/rows";
import { MembersTab } from "./MembersTab";
import { ResponderPage } from "./ResponderPage";
import { TextArea } from "../ui/Input";
import { tabPanelProps, Tabs } from "../ui/Tabs";
import { SidePanel, SidePanelHeader } from "../side-panel/SidePanel";

type RoomPage = "responder" | "folder";
const ROOM_TABS = ["details", "library", "members"] as const;
type RoomTab = (typeof ROOM_TABS)[number];
const TAB_LABEL: Record<RoomTab, LocaleKey> = { details: "botPanel.tab.details", library: "botPanel.tab.library", members: "room.panel.members" };

/** The tab each group's panel was last on, for as long as the window is open. */
const lastTabs = new Map<string, RoomTab>();

const PAGES: Record<RoomPage, { title: LocaleKey; intro: LocaleKey }> = {
  responder: { title: "room.panel.whoResponds", intro: "room.panel.responder.intro" },
  folder: { title: "room.folder.title", intro: "room.folder.detail" },
};

function RoomHero({ group, members }: { group: Group; members: Bot[] }) {
  return (
    <div className="flex flex-col items-center text-center">
      <div data-room-panel-faces className="mt-0.5 flex -space-x-3">
        {members.slice(0, 3).map((member) => (
          <BotAvatar key={member.id} bot={member} size={52} animated={false} />
        ))}
      </div>
      <h2 id="room-panel-title" className="mt-2.5 max-w-full truncate px-1.5 text-2xl font-semibold text-ink">{group.name}</h2>
      {group.description && <p className="mt-px line-clamp-2 max-w-full text-base text-ink-secondary">{group.description}</p>}
    </div>
  );
}

function InstructionsRow({ group }: { group: Group }) {
  const bulletin = useBulletinEditor(group);
  const editRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (bulletin.open || !refocus.current) return;
    refocus.current = false;
    editRef.current?.focus();
  }, [bulletin.open]);
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
    }
    if (event.key === "Escape" || (event.key === "Enter" && (event.metaKey || event.ctrlKey))) refocus.current = true;
    bulletin.onKeyDown(event);
  };

  if (bulletin.open) {
    return (
      <ColRow data-panel-row="instructions">
        <RowText title={t("room.panel.instructions")} />
        <TextArea
          autoFocus
          dir="auto"
          aria-label={t("room.panel.instructions")}
          value={bulletin.draft}
          onChange={(event) => bulletin.setDraft(event.target.value)}
          onBlur={bulletin.save}
          onKeyDown={onKeyDown}
          placeholder={t("room.bulletin.placeholder")}
          rows={6}
          className="leading-relaxed"
        />
        <div className="flex justify-end">
          <button
            type="button"
            data-panel-done="instructions"
            // Keeps the field focused, so its blur does not save before Done does.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              refocus.current = true;
              bulletin.save();
            }}
            className={buttonCls}
          >
            {t("botSettings.simple.done")}
          </button>
        </div>
      </ColRow>
    );
  }
  const firstLine = group.bulletin.split("\n")[0]?.trim();
  return (
    <button
      ref={editRef}
      type="button"
      data-panel-edit="instructions"
      aria-label={`${t("botSettings.simple.edit")}: ${t("room.panel.instructions")}`}
      onClick={bulletin.start}
      className={cn(rowCls, "w-full text-left hover:bg-fill")}
    >
      <RowIcon icon={FileText} />
      <RowText
        title={t("room.panel.instructions")}
        hint={<span dir="auto" className="line-clamp-1">{firstLine || t("room.panel.instructionsHint")}</span>}
      />
      <ChevronRight size={15} className="shrink-0 text-ink-tertiary" aria-hidden="true" />
    </button>
  );
}

export function RoomPanel({ group, onClose }: { group: Group; onClose: () => void }) {
  const { state } = useStore();
  const [page, setPage] = useState<RoomPage | null>(null);
  const [tab, setTab] = useState<RoomTab>(() => lastTabs.get(group.id) ?? "details");
  const phone = !useMediaQuery(SIDEBAR_INLINE, true);
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const leftPage = useRef<RoomPage | null>(null);
  const members = useMemo(
    () => group.memberIds.map((id) => state.bots.find((bot) => bot.id === id)).filter((bot): bot is Bot => Boolean(bot)),
    [group.memberIds, state.bots],
  );
  const folder = roomWorkingFolder(group);

  const openTab = (next: RoomTab) => {
    lastTabs.set(group.id, next);
    setTab(next);
  };
  const openPage = (next: RoomPage) => {
    setPage(next);
    bodyRef.current?.scrollTo({ top: 0 });
  };
  const back = () => {
    leftPage.current = page;
    setPage(null);
  };

  // The row or Back button that was pressed is gone with the view it sat in: focus moves to its counterpart, so the
  // next Escape still lands in the panel.
  useEffect(() => {
    if (page !== null) {
      panelRef.current?.querySelector<HTMLElement>("[data-panel-back]")?.focus();
    } else if (leftPage.current) {
      bodyRef.current?.querySelector<HTMLElement>(`[data-panel-page="${leftPage.current}"]`)?.focus();
      leftPage.current = null;
    }
  }, [page]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented || page === null) return;
    event.preventDefault();
    event.stopPropagation();
    back();
  };

  return (
    <SidePanel ref={panelRef} id={BOT_PANEL_ID} aria-labelledby="room-panel-title" data-room-panel onKeyDown={onKeyDown}>
      <SidePanelHeader title={page && t(PAGES[page].title)} back={page ? { label: group.name, onBack: back } : undefined}
        actions={page === null && <RoomMoreMenu group={group} />} closeLabel={t("botSettings.simple.close")} onClose={onClose} />

      <div ref={bodyRef} className="@container relative min-h-0 flex-1 overflow-y-auto px-5 pb-7">
        {page === null ? (
          <>
            <RoomHero group={group} members={members} />
            <Tabs id="room-panel" label={group.name} value={tab} onChange={openTab} className="mb-2.5 mt-3.5 [justify-content:safe_center]"
              options={ROOM_TABS.map((id) => ({ value: id, label: t(TAB_LABEL[id]), attrs: { "data-panel-tab": id } }))} />
            <div {...tabPanelProps("room-panel", tab)}>
              {tab === "details" && (
                <Card>
                  <NavRow
                    data-panel-page="responder"
                    icon={MessagesSquare}
                    title={t("room.panel.whoResponds")}
                    value={responderShortLabel(group, members)}
                    onClick={() => openPage("responder")}
                  />
                  <NavRow
                    data-panel-page="folder"
                    icon={Folder}
                    title={t("room.folder.title")}
                    value={folder?.name ?? t("room.panel.folder.own")}
                    tooltip={folder?.path}
                    onClick={() => openPage("folder")}
                  />
                  <InstructionsRow group={group} />
                </Card>
              )}
              {tab === "library" && (
                <LibraryList
                  key={group.id}
                  owner={{ kind: "groups", id: group.id }}
                  version={`${group.messages.at(-1)?.id ?? ""}:${Boolean(group.working)}`}
                  empty={t("room.library.empty")}
                  onShown={() => { if (phone) onClose(); }}
                />
              )}
              {tab === "members" && <MembersTab key={group.id} group={group} members={members} />}
            </div>
          </>
        ) : (
          <div data-panel-page-view={page}>
            <span id="room-panel-title" className="sr-only">{group.name}</span>
            <p className="mx-1 text-base leading-normal text-ink-secondary">{t(PAGES[page].intro)}</p>
            <div className="mt-4 flex flex-col gap-3">
              {page === "responder" ? <ResponderPage group={group} members={members} /> : <RoomWorkingFolder group={group} heading={false} />}
            </div>
          </div>
        )}
      </div>
    </SidePanel>
  );
}
