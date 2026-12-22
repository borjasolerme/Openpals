import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useStore } from "@/state/store";
import type { AppSettingsSection } from "@/state/store-types";
import { skillsLibraryEnabled } from "@/lib/feature-flags";
import { t } from "@/lib/i18n";
import { AdminOnly } from "./AdminOnly";
import { KeysPage } from "./keys/KeysPage";
import { KEY_CATALOG, keyMatches, keySection, type KeyEntry } from "./keys/key-catalog";
import { openKeySettings, useKeyFocus } from "./keys/key-focus";
import { OpenAtLoginRow } from "./OpenAtLoginRow";
import { AppUpdateRow } from "./AppUpdateRow";
import { AttachmentStorageSettings } from "./AttachmentStorageSettings";
import { DiagnosticsRow } from "./DiagnosticsRow";
import { DecisionModelSettings } from "./DecisionModelSettings";
import { EnginesSettings } from "./EnginesSettings";
import { LocalComputerSection } from "./LocalComputerSection";
import { CompanionSection } from "./CompanionSection";
import { ServerPairingCard } from "./ServerPairingCard";
import { LendThisComputerCard } from "./work-computer/LendThisComputerCard";
import { MoveBotsFold } from "./onboarding/MacHomeGuide";
import { PeopleSection } from "./PeopleSection";
import { ActivitySection } from "./ActivitySection";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { currentPhonePairingTarget } from "@/lib/phone-pairing";
import { CustomDomainSettings } from "./CustomDomainSettings";
import { BuiltInBrowserRow, ServerSitesRow } from "./BrowserSettingsRows";
import { LoginsSettings } from "./LoginsSettings";
import { BotsPlaceSection } from "./BotsPlaceSection";
import { WindowFrameRow } from "./WindowFrameRow";

import { Card } from "./ui/Card";
import { UsageSection } from "./UsageSection";
import { SkillsSection } from "./SkillsSection";
import { WorkspacesSection } from "./WorkspacesSection";
import { SkinPicker } from "./SkinPicker";
import { ThemeRow } from "./ThemeRow";
import { ChatWidthRow, SidebarToolsLayoutRow } from "./AppearanceSelectRows";
import { RoomTurnTimeoutSettings } from "./RoomTurnTimeoutSettings";
import { McpCallTimeoutSettings } from "./McpCallTimeoutSettings";
import { ProfileFields } from "./ProfileSettings";
import { ThreadConcurrencySettings } from "./ThreadConcurrencySettings";
import { AutomaticRecoverySettings } from "./AutomaticRecoverySettings";
import { PinnedPanelsSettings } from "./PinnedPanelsSettings";
import { DefaultBotSettings } from "./NewBotDialog";
import { WorkspaceBackupSettings } from "./WorkspaceBackupSettings";
import { ImportSettings } from "./ImportSettings";
import { cn } from "@/lib/cn";
import { scrollWithin } from "@/lib/scroll-within";
import { glassPopupFrameStyle } from "@/lib/glass-popup";
import { NotificationRows } from "./NotificationSettingsRows";
import { useAdvancedMode } from "@/lib/interface-mode";
import { Select } from "./Select";
import { SavedStepsRow } from "./SavedStepsRow";
import { AutomationIdeasRow } from "./AutomationIdeasRow";
import { BrowserProfilesRow, ColorUserBubblesRow, AdvancedModeRow, ExperimentalFeaturesRow, LanguageRow, NewBotEffortRow, PinnedCirclesRow, ReplayTourRow, RunCardRow, FollowUpRow, SendKeyRow, ToolCallsRow, UniversalPinsRow } from "./AppSettingsRows";
import { SIMPLE_ADVANCED_ONLY, SimpleAiPage, SimpleBillingPage, SimpleComputerPage, SimpleGeneralPage, SimpleLooksPage, SimpleAboutPage, VersionRow, type Disclose, type SimpleDisclosureId } from "./SettingsSimplePages";
import { useSheetClose } from "./ui/Dialog";
import { IconButton } from "./ui/IconButton";
import { Row, rowClass } from "./ui/Row";
import { SECTIONS, SETTINGS_GROUPS, SIMPLE_HIDDEN_SECTIONS, SIMPLE_PAGES, availableSettingsSections, type SimpleSettingsPage } from "./settings-sections";

export const SIMPLE_FOLDED: Partial<Record<AppSettingsSection, SimpleDisclosureId>> = {
  connections: "ai-keys",
  remote: "computer-elsewhere",
};

function simpleSettingsPages(available: ReadonlySet<AppSettingsSection>, open: AppSettingsSection): SimpleSettingsPage[] {
  const pages = SIMPLE_PAGES
    .map((page) => ({ ...page, sections: page.sections.filter((id) => available.has(id)) }))
    .filter((page) => page.sections.length > 0);
  const hidden = SIMPLE_HIDDEN_SECTIONS.includes(open) && available.has(open) ? SECTIONS.find((entry) => entry.id === open) : undefined;
  if (hidden) pages.push({ id: hidden.id, labelKey: hidden.labelKey, icon: hidden.icon, sections: [hidden.id] });
  return pages;
}

export function revealSettingsBlock(
  scroller: Parameters<typeof scrollWithin>[0] & { querySelector: (selector: string) => Parameters<typeof scrollWithin>[1] | null },
  section: AppSettingsSection,
  indexInPage: number,
): void {
  if (indexInPage <= 0) { scroller.scrollTop = 0; return; }
  const block = scroller.querySelector(`[data-settings-block="${section}"]`);
  if (block) scrollWithin(scroller, block);
}

function simplePageMatches(page: SimpleSettingsPage, query: string): boolean {
  if (!query) return true;
  if ([t(page.labelKey), ...page.keywords ?? []].some((part) => part.toLowerCase().includes(query))) return true;
  return page.sections.some((id) => {
    const entry = SECTIONS.find((candidate) => candidate.id === id);
    return entry ? sectionMatches(entry, query) : false;
  });
}

export function sectionMatches(section: (typeof SECTIONS)[number], query: string): boolean {
  if (!query) return true;
  if (section.id === "connections" && KEY_CATALOG.some((entry) => keyMatches(entry, query))) return true;
  return [t(section.labelKey), ...section.keywords].some((part) => part.toLowerCase().includes(query));
}

function keySearchResults(query: string): KeyEntry[] {
  return query ? KEY_CATALOG.filter((entry) => keyMatches(entry, query)).slice(0, 8) : [];
}

const openKeyResult = (entry: KeyEntry) => entry.uses ? openKeySettings(entry.uses, entry.id) : openKeySettings(entry.id);

const RAIL_ROW = "gap-2.25 px-2.25 py-1.75 text-base";

export function SettingsModal() {
  const { state, dispatch } = useStore();
  const advanced = useAdvancedMode();
  const requested = state.appSettingsSection;
  const section: AppSettingsSection =
    requested === "remote"
      ? "companion"
      : requested === "updates" ? "general" : requested;
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchFirst = useRef(advanced);
  const [query, setQuery] = useState("");
  useEffect(() => window.ogb?.onOpenAppSettings?.(() => setQuery("")), []);
  const q = query.trim().toLowerCase();
  const ownerOrAdmin = useOwnerOrAdmin();
  const availableSections = availableSettingsSections(state.config, ownerOrAdmin);
  const visibleSections = availableSections.filter((entry) => sectionMatches(entry, q));

  const simpleAvailable = new Set<AppSettingsSection>([...availableSections.map((entry) => entry.id), "about" as const]);
  const simplePages = advanced ? [] : simpleSettingsPages(simpleAvailable, section);
  const visiblePages = simplePages.filter((page) => simplePageMatches(page, q));
  const currentPage = simplePages.find((page) => page.sections.includes(section));

  const sectionLabelKey = advanced
    ? SECTIONS.find((entry) => entry.id === section)?.labelKey
    : currentPage?.labelKey;
  const nextVisibleSection = advanced
    ? visibleSections.some((entry) => entry.id === section) ? undefined : visibleSections[0]?.id
    : currentPage && visiblePages.includes(currentPage)
      ? undefined
      : visiblePages[0] && (visiblePages[0].sections.find((id) => visibleSections.some((entry) => entry.id === id)) ?? visiblePages[0].sections[0]);

  useEffect(() => {
    if (nextVisibleSection) dispatch({ type: "toggleAppSettings", open: true, section: nextVisibleSection });
  }, [dispatch, nextVisibleSection]);

  const [folds, setFolds] = useState<Partial<Record<SimpleDisclosureId, boolean>>>({});
  const keyFocus = useKeyFocus();
  useEffect(() => { if (keyFocus) setFolds((current) => current["ai-keys"] ? current : { ...current, "ai-keys": true }); }, [keyFocus]);
  const disclose: Disclose = (id) => {
    const open = q !== "" || (folds[id] ?? SIMPLE_FOLDED[requested] === id);
    return { id, open, onToggle: () => setFolds((current) => ({ ...current, [id]: !open })) };
  };
  const { close, frameProps } = useSheetClose(() => dispatch({ type: "toggleAppSettings", open: false }));
  const [looks, setLooks] = useState(false);
  const [reveal, setReveal] = useState<string | null>(null);
  const advancedMatches = advanced || !q ? [] : SIMPLE_ADVANCED_ONLY.filter((key) => t(key).toLowerCase().includes(q));
  const keyResults = !availableSections.some((entry) => entry.id === "connections") ? [] : keySearchResults(q);
  const keyResultButtons = (className: string) => keyResults.map((entry) => (
    <button key={entry.id} type="button" data-settings-key-result={entry.id} className={className}
      onClick={() => { setQuery(""); setLooks(false); dispatch(openKeyResult(entry)); }}>
      <span>{t(entry.labelKey)} <span className="text-ink-secondary">· {t(keySection(entry).titleKey)}</span></span>
    </button>
  ));

  const sectionIndex = currentPage?.sections.indexOf(section) ?? 0;
  const revealBlock = (!advanced && requested === "remote") || requested === "updates" ? requested : section;
  useEffect(() => {
    if (scrollRef.current) revealSettingsBlock(scrollRef.current, revealBlock as AppSettingsSection, revealBlock !== section ? 1 : advanced ? 0 : sectionIndex);
  }, [advanced, revealBlock, section, sectionIndex]);
  useEffect(() => {
    if (!reveal) return;
    const block = scrollRef.current?.querySelector(`[data-settings-block="${reveal}"]`);
    if (scrollRef.current && block) scrollWithin(scrollRef.current, block);
    setReveal(null);
  }, [reveal]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const search = dialog?.querySelector<HTMLInputElement>("[data-settings-search]");
    if (searchFirst.current && search?.checkVisibility()) search.focus();
    else dialog?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (!searchFirst.current && dialog && document.activeElement === dialog && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey
        && search?.checkVisibility()) {
        event.preventDefault();
        search.focus();
        setQuery((current) => current + event.key);
        return;
      }
      // A child editor owns Escape and its focus trap, including while saving.
      if (event.defaultPrevented || (dialog && [...dialog.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')]
        .some(child => child.getClientRects().length))) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.checkVisibility());
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus();
    };
  }, [close]);

  const openSection = (id: AppSettingsSection) => dispatch({ type: "toggleAppSettings", open: true, section: id });

  const phoneFocus = state.appSettingsPhonePairing;
  const computerPairs = currentPhonePairingTarget() === "computer";
  const remoteAccess = {
    client: <BotsPlaceSection />,
    lend: <LendThisComputerCard />,
    domain: <CustomDomainSettings />,
    // Security: the server decides who may pair (an owner or admin session), not this gate.
    pairing: <ServerPairingCard focusRequest={computerPairs ? 0 : phoneFocus} simple={!advanced} />,
    companion: <CompanionSection focusRequest={computerPairs ? phoneFocus : 0} />,
  };

  const renderSection = (id: AppSettingsSection) => {
    switch (id) {
      case "general":
        return (
          <>
            <AdvancedModeRow />

            <Card title={t("settings.profile.title")} subtitle={t("settings.profile.sharedSubtitle")}>
              <ProfileFields />
            </Card>

            <LanguageRow />
            <OpenAtLoginRow />
            <AppUpdateRow />
            <SendKeyRow />
            <FollowUpRow />
            <ToolCallsRow />
            <RunCardRow />
            <NotificationRows />
            <NewBotEffortRow />
            <SavedStepsRow />
            <AutomationIdeasRow />
            <DefaultBotSettings />
            <AttachmentStorageSettings />
            <PinnedPanelsSettings />
          </>
        );
      case "appearance":
        return (
          <>
            <ThemeRow />
            <Card title={t("settings.skin.title")} subtitle={t("settings.skin.subtitle")}>
              <SkinPicker />
            </Card>
            <ChatWidthRow />
            <ColorUserBubblesRow />
            <SidebarToolsLayoutRow />
            <WindowFrameRow />
            <PinnedCirclesRow />
            <UniversalPinsRow />
          </>
        );
      case "limits":
        return <><RoomTurnTimeoutSettings /><McpCallTimeoutSettings /><ThreadConcurrencySettings /><AutomaticRecoverySettings /></>;
      case "about":
        return <><VersionRow /><ReplayTourRow /><DiagnosticsRow /></>;
      case "experimental":
        return <ExperimentalFeaturesRow />;
      case "connections":
        return <AdminOnly><KeysPage /></AdminOnly>;
      case "decisionModel": return <AdminOnly><DecisionModelSettings /></AdminOnly>;
      case "engines": return <AdminOnly><EnginesSettings /></AdminOnly>;
      case "backups": return <AdminOnly><div className="flex flex-col gap-4"><WorkspaceBackupSettings /><MoveBotsFold /></div></AdminOnly>;
      case "import": return <AdminOnly><ImportSettings /></AdminOnly>;
      case "companion":
        return <>{remoteAccess.client}{remoteAccess.pairing}{remoteAccess.companion}{remoteAccess.lend}{remoteAccess.domain}</>;
      case "computer":
        return <><BuiltInBrowserRow /><ServerSitesRow /><BrowserProfilesRow /><AdminOnly><LocalComputerSection /></AdminOnly></>;
      case "logins":
        return <LoginsSettings />;
      case "usage":
        return <AdminOnly note="settings.adminOnly.usage"><UsageSection /></AdminOnly>;
      case "skills":
        return skillsLibraryEnabled(state.config) ? <SkillsSection /> : null;
      case "people":
        return <PeopleSection />;
      case "activity":
        return <ActivitySection />;
      case "workspaces":
        return <WorkspacesSection />;
      default:
        return null;
    }
  };

  const renderSimplePage = (page: SimpleSettingsPage) => {
    const has = (id: AppSettingsSection) => page.sections.includes(id);
    switch (page.id) {
      case "general": return looks
        ? <SimpleLooksPage onBack={() => { setLooks(false); setReveal("appearance"); }} />
        : <SimpleGeneralPage has={has} peopleOpen={section === "people"} onLooks={() => setLooks(true)} />;
      case "ai": return <SimpleAiPage has={has} disclose={disclose} connections={renderSection("connections")} />;
      case "computer": return <SimpleComputerPage has={has} remoteAccess={remoteAccess} disclose={disclose} />;
      case "billing": return <SimpleBillingPage has={has} disclose={disclose} />;
      case "about": return <SimpleAboutPage />;
      default:
        return page.sections.map((id) => <section key={id} data-settings-block={id} className="flex scroll-mt-4 flex-col gap-4">{renderSection(id)}</section>);
    }
  };

  const searchField = (className: string, inputClassName: string) => (
    <div className={className}>
      <Search size={15} aria-hidden="true" className="shrink-0 text-ink-secondary" />
      <input
        data-settings-search
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          if (query) setQuery("");
          else close();
        }}
        placeholder={t("settings.search")}
        aria-label={t("settings.searchAria")}
        className={inputClassName}
      />
    </div>
  );

  if (!advanced) {
    const looksOpen = looks && currentPage?.id === "general";
    const goTo = (id: AppSettingsSection) => { setLooks(false); openSection(id); };
    return (
      <div
        className="glass-popup-frame"
        data-settings-sheet
        data-settings-look="simple"
        style={glassPopupFrameStyle()}
        onMouseDown={(e) => e.target === e.currentTarget && close()}
      {...frameProps}
      >
        <div aria-hidden="true" className="glass-scrim pointer-events-none absolute inset-0" />
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-settings-title"
          tabIndex={-1}
          style={{ outline: "none" }}
          className="glass-surface glass-popup animate-dialog-in relative flex overflow-hidden rounded-2xl text-ink"
        >
          <span id="app-settings-title" className="sr-only">{t("settings.title")}</span>
          <nav aria-label={t("settings.title")} className="glass-rail hidden min-h-0 w-49.5 shrink-0 flex-col gap-0.5 overflow-y-auto px-3 py-4 sm:flex">
            {searchField(
              "mb-2 flex h-control shrink-0 items-center gap-2 rounded-lg bg-fill-subtle px-2 text-base focus-within:ring-2 focus-within:ring-focus/60",
              "w-full min-w-0 bg-transparent text-base text-ink placeholder:text-ink-secondary focus:outline-none",
            )}
            {visiblePages.length === 0 && advancedMatches.length === 0 && keyResults.length === 0 && (
              <div className="px-2 py-3 text-base text-ink-secondary">{t("settings.noMatch", { query: query.trim() })}</div>
            )}
            {visiblePages.map((page) => {
              const Icon = page.icon;
              const current = page === currentPage;
              return (
                <Row
                  key={page.id}
                  data-settings-page={page.id}
                  onClick={() => goTo(page.sections[0]!)}
                  aria-current={current ? "page" : undefined}
                  selected={current}
                  className={RAIL_ROW}
                  leading={<Icon aria-hidden="true" />}
                  title={t(page.labelKey)}
                />
              );
            })}
            {advancedMatches.map((key) => (
              <button
                key={key}
                type="button"
                data-settings-advanced-only={key}
                onClick={() => { setQuery(""); goTo("general"); setReveal("advanced-mode"); }}
                className={rowClass(false, RAIL_ROW)}
              >
                <span>{t(key)} <span className="text-ink-secondary">· {t("settings.simple.advanced")}</span></span>
              </button>
            ))}
            {keyResultButtons(rowClass(false, RAIL_ROW))}
          </nav>

          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="flex shrink-0 items-center gap-3 py-3 pl-4 pr-14 sm:pb-1.5 sm:pl-12 sm:pt-8">
              <Select className="min-w-0 sm:hidden"
                aria-label={t("settings.title")}
                value={currentPage?.id ?? ""}
                onChange={(event) => {
                  setQuery("");
                  const page = simplePages.find((candidate) => candidate.id === event.target.value);
                  if (page) goTo(page.sections[0]!);
                }}
              >
                {simplePages.map((page) => (
                  <option key={page.id} value={page.id}>{t(page.labelKey)}</option>
                ))}
              </Select>
              <h2 className="hidden truncate text-xl font-medium leading-6 tracking-tight text-ink sm:block">
                {looksOpen ? t("settings.simple.page.looks") : currentPage ? t(currentPage.labelKey) : null}
              </h2>
            </header>
            <IconButton
              onClick={close}
              label={t("settings.close")}
              data-shortcut="close-panel"
              size="lg"
              className="absolute end-2.5 top-2.5"
              icon={<X size={16} aria-hidden="true" />}
            />

            <div
              ref={scrollRef}
              data-settings-scroll
              className={cn(
                "flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-4 pb-8 pt-4 sm:px-8 sm:pb-7 sm:pt-5.5",
                "[&_.uppercase]:normal-case [&_.uppercase]:tracking-normal",
              )}
            >
              {currentPage ? renderSimplePage(currentPage) : null}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="glass-popup-frame"
      data-settings-sheet
      data-settings-look="advanced"
      style={glassPopupFrameStyle()}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      {...frameProps}
    >
      {/* A sibling, not the parent: a backdrop-filter on an ancestor would stop the pop-up's own glass from seeing the app behind it. */}
      <div aria-hidden="true" className="glass-scrim pointer-events-none absolute inset-0" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-settings-title"
        tabIndex={-1}
        className="glass-surface glass-popup animate-dialog-in relative flex overflow-hidden rounded-2xl outline-none"
      >
        <span id="app-settings-title" className="sr-only">{t("settings.title")}</span>
        <nav className="glass-rail hidden min-h-0 w-50 shrink-0 flex-col gap-1 overflow-y-auto border-r border-hairline/30 p-3 sm:flex">
          <div className="shrink-0 px-2 py-3 text-lg font-semibold text-ink">
            {t("settings.title")}
          </div>
          {searchField(
            "mb-2 mt-1 flex h-control shrink-0 items-center gap-2 rounded-lg bg-fill-subtle px-2 text-base focus-within:ring-2 focus-within:ring-focus/60",
            "w-full min-w-0 bg-transparent text-base text-ink placeholder:text-ink-tertiary focus:outline-none",
          )}
          {visibleSections.length === 0 && (
            <div className="px-2.5 py-4 text-base leading-relaxed text-ink-secondary">
              {t("settings.noMatch", { query: query.trim() })}
            </div>
          )}
          {SETTINGS_GROUPS.map((group) => {
            const entries = visibleSections.filter((entry) => entry.group === group.id);
            if (entries.length === 0) return null;
            return (
              <div key={group.id} role="group" aria-labelledby={`settings-group-${group.id}`} data-settings-group={group.id} className="flex flex-col gap-0.5 pb-2">
                <div id={`settings-group-${group.id}`} className="px-2 pb-1 pt-2 text-sm font-medium text-ink-tertiary">
                  {t(group.labelKey)}
                </div>
                {entries.map(({ id, labelKey, icon: Icon }) => (
                  <Row
                    key={id}
                    data-settings-section={id}
                    onClick={() => openSection(id)}
                    aria-current={section === id ? "page" : undefined}
                    selected={section === id}
                    className={RAIL_ROW}
                    leading={<Icon aria-hidden="true" />}
                    title={t(labelKey)}
                  />
                ))}
              </div>
            );
          })}
          {keyResultButtons(rowClass(false, RAIL_ROW))}
        </nav>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline/30 px-3 py-3 sm:pl-9">
            <Select className="min-w-0 sm:hidden"
              aria-label={t("settings.title")}
              value={section}
              onChange={(event) => {
                setQuery("");
                openSection(event.target.value as AppSettingsSection);
              }}
            >
              {SETTINGS_GROUPS.map((group) => {
                const entries = availableSections.filter((entry) => entry.group === group.id);
                return entries.length === 0 ? null : (
                  <optgroup key={group.id} label={t(group.labelKey)}>
                    {entries.map(({ id, labelKey }) => (
                      <option key={id} value={id}>{t(labelKey)}</option>
                    ))}
                  </optgroup>
                );
              })}
            </Select>
            <span className="hidden text-lg font-semibold text-ink sm:block">
              {sectionLabelKey ? t(sectionLabelKey) : null}
            </span>
            <IconButton
              onClick={close}
              label={t("settings.close")}
              data-shortcut="close-panel"
              icon={<X size={16} />}
            />
          </div>

          <div ref={scrollRef} className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4 sm:px-5 sm:pb-5">
            {renderSection(section)}
          </div>
        </div>
      </div>
    </div>
  );
}
