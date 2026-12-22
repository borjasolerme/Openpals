import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Settings } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { Bot, BotSettingsSection } from "@/state/store-types";
import { ChatShareMenu } from "@/components/ChatMoreMenu";
import type { useBotSettingsDerived } from "../bot-settings/useBotSettingsDerived";
import { AvatarEditorCard } from "./AvatarEditorCard";
import { ComputerTab } from "./ComputerTab";
import { DetailsTab } from "./DetailsTab";
import { LibraryTab } from "./LibraryTab";
import { PANEL_TABS, PAGES, TAB_LABEL, type OpenPage, type PanelTab, type PanelTarget, type SimplePageId } from "./page-registry";
import { PageBody, pageSurfaceCls } from "./pages";
import { linkTarget, usePanelLink, type PanelLink } from "./panel-link";
import { PanelHero } from "./PanelHero";
import { SidePanelHeader } from "../side-panel/SidePanel";
import { RoundButton, roundButtonClass } from "../ui/RoundButton";
import { tabPanelProps, Tabs } from "../ui/Tabs";

/** The tab each bot's panel was last on, for as long as the window is open. */
const lastTabs = new Map<string, PanelTab>();

function initialTarget(section: BotSettingsSection | null, link: PanelLink | null): PanelTarget {
  return section ? linkTarget(section, link) : { tab: "details" };
}

export function BotPanel({ bot, derived, linkedSection, onClose }: {
  bot: Bot;
  derived: ReturnType<typeof useBotSettingsDerived>;
  linkedSection: BotSettingsSection | null;
  onClose: () => void;
}) {
  const link = usePanelLink();
  const [tab, setTab] = useState<PanelTab>(() => linkedSection ? initialTarget(linkedSection, link).tab : lastTabs.get(bot.id) ?? "details");
  const [stack, setStack] = useState<SimplePageId[]>(() => {
    const page = initialTarget(linkedSection, link).page;
    return page ? [page] : [];
  });
  const [routineId, setRoutineId] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(() => initialTarget(linkedSection, link).anchor ?? null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingInstructions, setEditingInstructions] = useState(() => Boolean(initialTarget(linkedSection, link).editInstructions));
  const bodyRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const page = stack.at(-1) ?? null;

  // Where each page under the shown one was left: its scroll position and the row that opened the next.
  const places = useRef<Array<{ top: number; row: string | null }>>([]);
  const returning = useRef<{ top: number; row: string | null } | null>(null);

  const scrollTop = () => bodyRef.current?.scrollTo({ top: 0 });
  const go = (target: PanelTarget) => {
    setTab(target.tab);
    lastTabs.set(bot.id, target.tab);
    places.current = [];
    setStack(target.page ? [target.page] : []);
    setAnchor(target.anchor ?? null);
    setEditorOpen(false);
    setEditingInstructions(Boolean(target.editInstructions));
    scrollTop();
  };
  const openTab = (next: PanelTab) => {
    const strip = tabsRef.current;
    const stuckAt = strip ? Math.min(bodyRef.current?.scrollTop ?? 0, strip.offsetTop) : 0;
    go({ tab: next });
    requestAnimationFrame(() => bodyRef.current?.scrollTo({ top: stuckAt }));
  };
  const openPage: OpenPage = (next, routine) => {
    places.current.push({ top: bodyRef.current?.scrollTop ?? 0, row: routine ? `${next}:${routine}` : next });
    if (routine) setRoutineId(routine);
    setStack((current) => [...current, next]);
    setEditorOpen(false);
    scrollTop();
  };
  const closeEditor = () => {
    setEditorOpen(false);
    // The card held focus: hand it back to the avatar that opened it, before the card goes, not to the page body.
    editorRef.current?.querySelector<HTMLElement>("[data-panel-avatar]")?.focus();
  };
  const back = () => {
    returning.current = places.current.pop() ?? { top: 0, row: null };
    setStack((current) => current.slice(0, -1));
    setEditingInstructions(false);
  };
  useLayoutEffect(() => {
    const place = returning.current;
    if (!place) return;
    returning.current = null;
    bodyRef.current?.scrollTo({ top: place.top });
    if (place.row) bodyRef.current?.querySelector<HTMLElement>(`[data-panel-page="${place.row}"]`)?.focus({ preventScroll: true });
  }, [page]);

  // A new link re-runs this even when it names the section already linked, so a repeated link lands there again.
  useEffect(() => {
    if (linkedSection) go(linkTarget(linkedSection, link));
  }, [linkedSection, link]);

  useEffect(() => {
    if (!anchor) return;
    bodyRef.current?.querySelector(`[data-panel-card="${anchor}"]`)?.scrollIntoView({ block: "start" });
    setAnchor(null);
  }, [anchor, page, tab]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const target = event.target as Partial<Element> | null;
    const inDialog = typeof target?.closest === "function" ? target.closest('[role="dialog"], [role="alertdialog"]') : null;
    // A dialog of its own (one this panel opened, perhaps portaled) owns its Escape; the settings dialog this panel
    // sits in, and the avatar editor, do not.
    const ownDialog = inDialog && !inDialog.contains(event.currentTarget) && inDialog !== editorRef.current && !editorRef.current?.contains(inDialog);
    if (ownDialog) return;
    if (editorOpen) closeEditor();
    else if (stack.length > 0) back();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const routine = page === "routine" ? derived.botRoutines.find((candidate) => candidate.id === routineId) : undefined;
  const routineGone = page === "routine" && !routine;
  useEffect(() => {
    if (routineGone) back();
  }, [routineGone]);

  const title = page && (routine?.name ?? t(PAGES[page].title, { name: bot.name }));
  const backLabel = stack.length > 1 ? t(PAGES[stack[stack.length - 2]!].title, { name: bot.name }) : t(TAB_LABEL[tab]);

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
      {page === null
        ? <SidePanelHeader closeLabel={t("botSettings.simple.close")} onClose={onClose} actions={<>
            <ChatShareMenu bot={bot} className={roundButtonClass} />
            <RoundButton data-panel-gear label={t("botPanel.page.settings")} icon={<Settings size={18} />} onClick={() => openPage("settings")} />
          </>} />
        : <SidePanelHeader title={title} back={{ label: backLabel, onBack: back }}
            closeLabel={t("botSettings.simple.close")} onClose={onClose} />}

      <div ref={bodyRef} className="[container-type:size] relative min-h-0 flex-1 overflow-y-auto px-4 pb-7">
        {page === null ? (
          <>
            <div className="relative" ref={editorRef}>
              <PanelHero
                bot={bot}
                activeState={derived.activeState}
                patch={derived.patch}
                editorOpen={editorOpen}
                onToggleEditor={() => setEditorOpen((open) => !open)}
              />
              {editorOpen && (
                <>
                  <div className="fixed inset-0 z-20" aria-hidden="true" data-panel-scrim onClick={closeEditor} />
                  <AvatarEditorCard bot={bot} activeState={derived.activeState} onPatch={derived.patch} onClose={closeEditor} />
                </>
              )}
            </div>
            <div ref={tabsRef} className="sticky top-0 z-[1] -mx-4 mt-3.5 bg-app px-4 pb-2.5 pt-1 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-linear-to-b after:from-app after:to-transparent">
              <Tabs id="bot-panel" label={t("botSettings.simple.tabs")} value={tab} onChange={openTab} className="[justify-content:safe_center]"
                options={PANEL_TABS.map((id) => ({ value: id, label: t(TAB_LABEL[id]), attrs: { "data-panel-tab": id } }))} />
            </div>
            <div {...tabPanelProps("bot-panel", tab)} className="min-h-[calc(100cqh-3.5rem)]">
              {tab === "details" && <DetailsTab bot={bot} derived={derived} onOpen={openPage} />}
              {tab === "library" && <LibraryTab bot={bot} onOpen={openPage} />}
              {tab === "computer" && <ComputerTab bot={bot} derived={derived} onOpen={openPage} />}
            </div>
          </>
        ) : (
          <div data-panel-page-view={page}>
            <span id="bot-settings-title" className="sr-only">{bot.name}</span>
            {PAGES[page].intro && <p className="mx-1 text-base leading-normal text-ink-secondary">{t(PAGES[page].intro, { name: bot.name })}</p>}
            <div className={cn("mt-4", pageSurfaceCls)}>
              <PageBody
                page={page}
                routine={routine}
                bot={bot}
                derived={derived}
                onOpen={openPage}
                editingInstructions={editingInstructions}
                onEditInstructions={setEditingInstructions}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
