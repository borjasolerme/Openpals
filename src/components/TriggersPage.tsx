import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, CalendarDays, List, Plus, PlugZap, Zap } from "lucide-react";

import { useDesktopCapabilities, windowFramed } from "@/components/DesktopCapabilities";
import { automationsFrom, automationSentence, automationStatus, orderAutomations, runLine, statusLine, type Automation } from "@/lib/automations";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { isRoutineProblemRun } from "@/lib/routines";
import { saveWebhookCredential, webhookCredentialStore } from "@/lib/webhook-credentials";
import { useStore } from "@/state/store";
import { useAutomationActions } from "./automations/actions";
import { AppEventEditor } from "./automations/AppEventEditor";
import { AutomationPanel } from "./automations/AutomationPanel";
import { AutomationsCalendar } from "./automations/AutomationsCalendar";
import { LimitWarnings } from "./automations/LimitWarnings";
import { NewAutomation, type SetUpKind } from "./automations/NewAutomation";
import { FixButton, StatusMark } from "./automations/parts";
import { RoutineEditor } from "./RoutineCalendarPage";
import { Select } from "./Select";
import { Switch } from "./SettingsPrimitives";
import { WebhookEditor } from "./WebhookTrigger";
import { Button } from "./ui/Button";
import { IconButton } from "./ui/IconButton";
import { SegmentedControl } from "./ui/SegmentedControl";

/** The bot filter earns its place only on a long list shared by several bots. */
const FILTER_FROM = 9;

/** Automations: every schedule and every "when another app sends something", each as one plain sentence. */
export function TriggersPage({ onBack, onOpenRoom }: { onBack: () => void; onOpenRoom: (id: string) => void }) {
  const { state, dispatch } = useStore();
  const { capabilities } = useDesktopCapabilities();
  const actions = useAutomationActions();
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const focus = state.routinesFocus;
  const view = focus?.view === "calendar" ? "calendar" : "list";
  const [openId, setOpenId] = useState<string | null>(focus?.section !== "logs" ? focus?.routineId ?? null : null);
  const [botFilter, setBotFilter] = useState(focus?.botId ?? "all");
  const [newText, setNewText] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ kind: SetUpKind; id?: string; botId?: string } | null>(null);
  const visibleBots = state.bots.filter((bot) => !bot.hidden);
  const botName = (botId: string) => state.bots.find((bot) => bot.id === botId)?.name ?? t("routines.unavailableBot");

  useEffect(() => {
    setBotFilter(focus?.botId ?? "all");
    // "Open" from a chat card or a notice names the automation: open its panel.
    if (focus?.routineId && focus.section !== "logs") setOpenId(focus.routineId);
  }, [focus]);
  useEffect(() => { backButtonRef.current?.focus({ preventScroll: true }); }, []);

  const all = useMemo(() => automationsFrom({ routines: state.routines, webhooks: state.webhooks, runs: state.routineRuns, bots: state.bots }),
    [state.routines, state.webhooks, state.routineRuns, state.bots]);
  const showFilter = all.length >= FILTER_FROM && new Set(all.map((automation) => automation.botId)).size > 1;
  const listed = orderAutomations(all.filter((automation) => !showFilter || botFilter === "all" || automation.botId === botFilter));
  const open = all.find((automation) => automation.id === openId) ?? null;
  const sentenceOf = (automation: Automation) => automationSentence(automation, botName(automation.botId));

  const macInset = capabilities.windowChrome === "mac-inset";
  const windowDragStyle = macInset ? ({ WebkitAppRegion: "drag" } as CSSProperties) : undefined;
  const windowNoDragStyle = macInset ? ({ WebkitAppRegion: "no-drag" } as CSSProperties) : undefined;
  const editRoutine = editing?.kind === "schedule" || editing?.kind === "event" ? state.routines.find((routine) => routine.id === editing.id) : undefined;
  const editWebhook = editing?.kind === "webhook" ? state.webhooks.find((webhook) => webhook.id === editing.id) : undefined;

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col bg-app animate-workspace-in">
      <header className={cn("shrink-0 border-b border-hairline/35 bg-app py-3 pr-4", macInset && !windowFramed(capabilities) && view === "calendar" ? "pl-21.5" : view === "list" ? "pl-12 md:pl-4 max-md:pl-14" : "pl-4")} style={windowDragStyle}>
        <div data-automations-header className="flex flex-wrap items-center gap-2 sm:gap-3">
          <IconButton ref={backButtonRef} onClick={onBack} label={t("automations.back")} icon={<ArrowLeft size={16} className="rtl:-scale-x-100" />} style={windowNoDragStyle} className={cn(view === "list" && "max-md:hidden")} />
          <h1 data-tour="automations-page" className="min-w-0 flex-1 truncate text-xl font-medium text-ink">{t("automations.title")}</h1>
          {showFilter && view === "list" && (
            <div className="max-w-45 max-sm:order-last max-sm:max-w-none max-sm:basis-full" style={windowNoDragStyle}>
              <Select size="lg" aria-label={t("automations.allBots")} value={botFilter} onChange={(event) => setBotFilter(event.target.value)} className="w-full">
                <option value="all">{t("automations.allBots")}</option>
                {visibleBots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
              </Select>
            </div>
          )}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3" style={windowNoDragStyle}>
            <SegmentedControl
              kind="tabs"
              label={t("automations.view")}
              options={[
                { value: "list", label: phoneIconLabel(<List size={15} aria-hidden="true" />, t("automations.list")) },
                { value: "calendar", label: phoneIconLabel(<CalendarDays size={15} aria-hidden="true" />, t("automations.calendar")) },
              ]}
              value={view}
              onChange={(option) => dispatch({ type: "showRoutines", view: option, botId: botFilter === "all" ? undefined : botFilter })}
              className="h-control-lg"
            />
            <Button variant="primary" size="lg" onClick={() => setNewText("")} className="max-sm:px-2"><Plus size={14} aria-hidden="true" /><span className="max-sm:sr-only">{t("automations.new")}</span></Button>
          </div>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {view === "calendar" ? <AutomationsCalendar botFilter={botFilter} selectedAutomationId={openId} onOpenAutomation={setOpenId} onOpenRoom={onOpenRoom} /> : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
              <LimitWarnings botFilter={showFilter ? botFilter : "all"} />
              {all.length === 0 && state.routinesLoadState !== "loading" && state.hydrated ? (
                <div data-automations-empty className="flex flex-col items-start gap-1 rounded-xl bg-composer px-4 py-4 ring-[0.5px] ring-line">
                  <p className="flex items-center gap-2 text-base text-ink"><Zap size={15} aria-hidden="true" className="shrink-0 text-ink-secondary" />{t("automations.empty.title")}</p>
                  <button type="button" onClick={() => setNewText(t("automations.empty.example"))} className="rounded-sm text-left text-sm text-ink-tertiary underline-offset-2 hover:text-ink hover:underline">{t("automations.empty.try")}</button>
                  <Button variant="primary" pill size="sm" onClick={() => setNewText("")} className="mt-2"><Plus size={14} aria-hidden="true" />{t("automations.new")}</Button>
                </div>
              ) : (
                <ul aria-label={t("automations.title")} className="flex flex-col rounded-xl bg-composer p-1 ring-[0.5px] ring-line">
                  {listed.map((automation) => {
                    const status = automationStatus(automation);
                    const name = automation.name.trim();
                    const unseenProblem = automation.runs.find((run) => isRoutineProblemRun(run) && !run.seenAt);
                    const problemLine = unseenProblem && runLine(unseenProblem);
                    return (
                      <li key={automation.id} data-automation={automation.id} data-automation-status={status.state} className={cn("relative flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors hover:bg-fill", openId === automation.id && "bg-fill-strong")}>
                        <span className="flex h-6 shrink-0 items-center"><StatusMark status={status} /></span>
                        <div className="min-w-0 flex-1">
                          <button type="button" onClick={() => setOpenId(automation.id)} className="flex max-w-full items-center gap-1.5 text-left text-base leading-6 text-ink after:absolute after:inset-0 after:rounded-lg">
                            {automation.kind === "event" && <PlugZap size={14} data-automation-event aria-label={t("automations.event.icon")} className="shrink-0 text-ink-secondary" />}<span className="truncate">{name || sentenceOf(automation)}</span>
                          </button>
                          {name && <div className="truncate text-sm text-ink-secondary" title={sentenceOf(automation)}>{sentenceOf(automation)}</div>}
                          {status.state === "needs-you"
                            ? <div className="relative z-10 mt-1 flex flex-wrap items-center gap-2 text-sm text-warning">{t("automations.needsYou", { reason: status.reason ?? "" })}<FixButton automation={automation} status={status} actions={actions} onEdit={() => setEditing({ kind: automation.kind, id: automation.id })} /></div>
                            : <div className="truncate text-sm text-ink-tertiary">{statusLine(automation)}</div>}
                          {problemLine && <button type="button" onClick={() => setOpenId(automation.id)} className="relative z-10 mt-1 flex items-baseline gap-2 text-left text-sm text-danger">
                            <span aria-hidden="true" className="size-2 shrink-0 self-center rounded-full bg-danger" />
                            <span>{problemLine.when} {problemLine.mark} {problemLine.text}</span>
                          </button>}
                          {actions.error && actions.errorFor?.endsWith(`:${automation.id}`) && <p role="alert" className="mt-1 text-sm text-danger">{actions.error}</p>}
                        </div>
                        {status.state !== "done" && <Switch checked={automation.enabled} disabled={actions.busy === `toggle:${automation.id}`} aria-label={t("automations.toggle", { name: automation.name })} onClick={() => void actions.toggle(automation)} className="relative z-10 mt-0.5 shrink-0" />}
                      </li>
                    );
                  })}
                </ul>
              )}
              {actions.error && !listed.some((automation) => actions.errorFor?.endsWith(`:${automation.id}`)) && <p role="alert" className="mt-3 text-sm text-danger">{actions.error}</p>}
              <RoutineWakeBar />
            </div>
          </div>
        )}
        {open && (
          <div className="absolute inset-y-0 right-0 z-30 flex shadow-lg lg:static lg:shadow-none">
            <AutomationPanel key={open.id} automation={open} sentence={sentenceOf(open)} onClose={() => setOpenId(null)} onDeleted={() => setOpenId(null)} onEdit={() => setEditing({ kind: open.kind, id: open.id })} />
          </div>
        )}
      </div>

      {newText !== null && (
        <NewAutomation initialText={newText} onClose={() => setNewText(null)} onSetUpYourself={(kind, botId) => { setNewText(null); setEditing({ kind, botId }); }} />
      )}
      {editing?.kind === "schedule" && (editRoutine || !editing.id) && <RoutineEditor routine={editRoutine} bots={visibleBots} initialBotId={editing.botId} plain onClose={() => setEditing(null)} />}
      {editing?.kind === "event" && (editRoutine || !editing.id) && <AppEventEditor routine={editRoutine} bots={visibleBots} initialBotId={editing.botId} onClose={() => setEditing(null)} />}
      {editing?.kind === "webhook" && (editWebhook || !editing.id) && (
        <WebhookEditor webhook={editWebhook} bots={visibleBots} initialBotId={editing.botId} onClose={() => setEditing(null)} onCredential={(credential, id) => { saveWebhookCredential(webhookCredentialStore(), id, credential); setOpenId(id); }} />
      )}
    </main>
  );
}

/** Its icon alone on a phone, where the header holds the title and two controls; screen readers read the words. */
function phoneIconLabel(icon: ReactNode, text: string) {
  return <><span className="sm:hidden">{icon}</span><span className="max-sm:sr-only">{text}</span></>;
}

/** While a Mac sleeps no schedule runs: the shell can hold it awake the hour before one is due, plugged in only. */
function RoutineWakeBar() {
  const bridge = typeof window !== "undefined" ? window.ogb?.routines : undefined;
  const [state, setState] = useState<DesktopRoutineWake | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    const load = () => bridge.wakeState().then((next) => { if (!cancelled) setState(next); }).catch(() => {});
    void load();
    const timer = window.setInterval(load, 30_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [bridge]);
  if (!bridge || !state) return null;
  return (
    <div className="mt-6 flex items-center justify-between gap-4 px-1 text-sm text-ink-secondary">
      <span>{t("automations.wake")}{state.keepAwake && state.onBattery ? ` ${t("automations.wakeBattery")}` : ""}</span>
      <Switch
        checked={state.keepAwake}
        disabled={busy}
        aria-label={t("automations.wake")}
        onClick={() => {
          setBusy(true);
          bridge.keepAwake(!state.keepAwake).then(setState).catch(() => {}).finally(() => setBusy(false));
        }}
        className="shrink-0 disabled:cursor-wait disabled:opacity-50"
      />
    </div>
  );
}
