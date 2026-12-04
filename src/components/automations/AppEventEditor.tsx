import { useEffect, useMemo, useRef, useState } from "react";
import { PlugZap, X } from "lucide-react";

import { useModalDialog } from "@/hooks/use-modal-dialog";
import { appName, configFromForm, eventName, loadAppTriggers, missingField, type AppEventField, type AppEventSchedule, type AppEventTriggerType } from "@/lib/app-events";
import { preloadConnectedApps } from "@/lib/connected-apps";
import { hasActiveConnection, type ConnectorStatus } from "@/lib/connector-status";
import { t } from "@/lib/i18n";
import type { Routine } from "@/lib/routines";
import { api, useStore, type Bot } from "@/state/store";
import { Select } from "../Select";
import { loadAppCards } from "../bot-settings/useBotApps";
import { Button } from "../ui/Button";
import { Input, TextArea } from "../ui/Input";

type Events = { state: "loading" } | { state: "ready"; triggers: AppEventTriggerType[] } | { state: "failed"; error: string };

const LABEL = "block text-base font-medium text-ink";
const HINT = "mt-1 text-sm text-ink-secondary";

/** "When something happens in an app": pick a connected app, one of its events, the event's own filters, then the bot
 * and what it does. Saved as a routine whose schedule is that event. */
export function AppEventEditor({ routine, bots, initialBotId, onClose }: {
  routine?: Routine;
  bots: readonly Bot[];
  initialBotId?: string;
  onClose: () => void;
}) {
  const { dispatch } = useStore();
  const saved = routine?.schedule.type === "app_event" ? routine.schedule : undefined;
  const [services, setServices] = useState<Record<string, ConnectorStatus> | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [toolkit, setToolkit] = useState(saved?.toolkit ?? "");
  const [events, setEvents] = useState<Events | null>(null);
  const [slug, setSlug] = useState(saved?.trigger ?? "");
  const [accountId, setAccountId] = useState(saved?.accountId ?? "");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(saved?.config ?? {}).map(([key, value]) => [key, String(value)])));
  const [match, setMatch] = useState(saved?.match ?? "");
  const [botId, setBotId] = useState(routine?.botId ?? initialBotId ?? bots[0]?.id ?? "");
  const [prompt, setPrompt] = useState(routine?.prompt ?? "");
  const [name, setName] = useState(routine?.name ?? "");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose);

  useEffect(() => {
    let live = true;
    void preloadConnectedApps().then((inventory) => { if (live) setServices(inventory.refused ? {} : inventory.services); });
    void loadAppCards().then((cards) => { if (live) setNames(new Map([...cards].map(([key, card]) => [key, card.label]))); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!toolkit) { setEvents(null); return; }
    let live = true;
    setEvents({ state: "loading" });
    loadAppTriggers(toolkit).then(
      (triggers) => { if (live) setEvents({ state: "ready", triggers }); },
      (failure: unknown) => { if (live) setEvents({ state: "failed", error: failure instanceof Error ? failure.message : String(failure) }); },
    );
    return () => { live = false; };
  }, [toolkit]);

  const connected = useMemo(() => Object.entries(services ?? {}).filter(([, status]) => hasActiveConnection(status)).map(([key]) => key)
    .concat(saved && services && !hasActiveConnection(services[saved.toolkit]) ? [saved.toolkit] : [])
    .sort((left, right) => appName(left, names.get(left)).localeCompare(appName(right, names.get(right)))), [services, names, saved]);
  const triggers = events?.state === "ready" ? events.triggers : [];
  const trigger = triggers.find((candidate) => candidate.slug === slug);
  const fields: AppEventField[] = trigger?.fields
    ?? (saved && slug === saved.trigger ? Object.keys(saved.config ?? {}).map((key) => ({ key, title: key, type: "string" as const, required: false })) : []);
  const accounts = (services?.[toolkit]?.accounts ?? []).filter((account) => /^active$/i.test(account.status));
  const app = toolkit ? appName(toolkit, names.get(toolkit)) : "";

  const save = async () => {
    const lacking = missingField(fields, values);
    if (lacking) { setError(t("automations.event.missing", { field: lacking.title })); return; }
    if (!toolkit || !slug || !botId || !prompt.trim()) return;
    const schedule: AppEventSchedule = {
      type: "app_event", toolkit, trigger: slug,
      eventName: trigger?.name ?? saved?.eventName,
      config: configFromForm(fields, values),
      ...(match.trim() ? { match: match.trim() } : {}),
      ...(accountId ? { accountId } : {}),
    };
    const title = name.trim() || `${app}: ${eventName(schedule)}`.slice(0, 80);
    setWorking(true);
    setError("");
    try {
      const response = await api(routine ? `/api/routines/${routine.id}` : "/api/routines", {
        method: routine ? "PATCH" : "POST",
        body: JSON.stringify({ name: title, prompt: prompt.trim(), botId, schedule, ...(routine ? {} : { enabled: true, runOn: "maus" }) }),
      });
      dispatch({ type: "routinePatched", routine: response.routine });
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setWorking(false);
    }
  };

  const fieldInput = (field: AppEventField) => {
    const value = values[field.key] ?? "";
    const set = (next: string) => setValues((current) => ({ ...current, [field.key]: next }));
    const label = `${field.title}${field.required ? "" : ` (${t("automations.event.optional")})`}`;
    if (field.type === "boolean" || field.choices?.length) {
      return (
        <Select size="sm" aria-label={label} value={value} onChange={(event) => set(event.target.value)} className="w-full">
          <option value="">{t("automations.event.any")}</option>
          {field.type === "boolean"
            ? <><option value="true">{t("automations.event.yes")}</option><option value="false">{t("automations.event.no")}</option></>
            : field.choices!.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
        </Select>
      );
    }
    return <Input aria-label={label} type={field.type === "number" ? "number" : "text"} value={value} onChange={(event) => set(event.target.value)} className="w-full" />;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-5 pt-[8vh] backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t(routine ? "automations.event.editTitle" : "automations.event.title")} tabIndex={-1} data-app-event-editor
        className="w-full max-w-140 rounded-2xl border border-hairline/60 bg-panel p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-ink"><PlugZap size={18} className="text-accent" aria-hidden="true" />{t(routine ? "automations.event.editTitle" : "automations.event.title")}</h2>
          <button type="button" onClick={onClose} aria-label={t("automations.event.cancel")} className="rounded-full p-1.5 text-ink-secondary hover:bg-raised hover:text-ink"><X size={16} /></button>
        </div>

        <div className="mt-4 space-y-4">
          {services === null ? <p className={HINT}>{t("automations.event.loadingApps")}</p> : connected.length === 0 ? (
            <div className="rounded-xl border border-hairline/45 bg-inset/50 p-3.5">
              <p className="text-base text-ink">{t("automations.event.noApps")}</p>
              <Button className="mt-2.5" onClick={() => { onClose(); dispatch({ type: "togglePlugins", open: true, surface: "apps" }); }}>{t("automations.event.openApps")}</Button>
            </div>
          ) : (
            <>
              <label className={LABEL}>{t("automations.event.app")}
                <Select aria-label={t("automations.event.app")} value={toolkit} onChange={(event) => { setToolkit(event.target.value); setSlug(""); setValues({}); setAccountId(""); }} className="mt-1.5 w-full">
                  <option value="" disabled>{t("automations.event.chooseApp")}</option>
                  {connected.map((key) => <option key={key} value={key}>{appName(key, names.get(key))}</option>)}
                </Select>
              </label>
              {toolkit && (
                <div className={LABEL}>{t("automations.event.event")}
                  {events?.state === "failed" ? <p role="alert" className="mt-1 text-sm text-danger">{t("automations.event.eventsFailed", { error: events.error })}</p>
                    : events?.state !== "ready" ? <p className={HINT}>{t("automations.event.loadingEvents")}</p>
                      : triggers.length === 0 ? <p className={HINT}>{t("automations.event.noEvents")}</p> : (
                        <Select aria-label={t("automations.event.event")} value={slug} onChange={(event) => { setSlug(event.target.value); setValues({}); }} className="mt-1.5 w-full">
                          <option value="" disabled>{t("automations.event.chooseEvent")}</option>
                          {triggers.map((candidate) => <option key={candidate.slug} value={candidate.slug}>{candidate.name}</option>)}
                        </Select>
                      )}
                  {trigger?.description && <p className={HINT}>{trigger.description}</p>}
                </div>
              )}
              {accounts.length > 1 && (
                <label className={LABEL}>{t("automations.event.account")}
                  <Select aria-label={t("automations.event.account")} value={accountId} onChange={(event) => setAccountId(event.target.value)} className="mt-1.5 w-full">
                    <option value="">{t("automations.event.anyAccount")}</option>
                    {accounts.map((account) => <option key={account.id} value={account.id}>{account.alias || account.id}</option>)}
                  </Select>
                </label>
              )}
              {slug && (
                <fieldset className="space-y-2.5" data-app-event-filters>
                  {fields.length > 0 && <legend className={LABEL}>{t("automations.event.filters")}</legend>}
                  {fields.map((field) => (
                    <div key={field.key}>
                      <span className="text-sm text-ink-secondary">{field.title}{field.required ? " *" : ""}</span>
                      {fieldInput(field)}
                      {field.description && <p className="mt-0.5 text-xs text-ink-tertiary">{field.description}</p>}
                    </div>
                  ))}
                  <div>
                    <span className="text-sm text-ink-secondary">{t("automations.event.match")}</span>
                    <Input aria-label={t("automations.event.match")} value={match} maxLength={200} placeholder={t("automations.event.matchPlaceholder")} onChange={(event) => setMatch(event.target.value)} className="w-full" />
                  </div>
                </fieldset>
              )}
              <label className={LABEL}>{t("automations.event.bot")}
                <Select aria-label={t("automations.event.bot")} value={botId} onChange={(event) => setBotId(event.target.value)} className="mt-1.5 w-full">
                  {bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
                </Select>
              </label>
              <label className={LABEL}>{t("automations.event.instructions")}
                <TextArea aria-label={t("automations.event.instructions")} value={prompt} rows={3} placeholder={t("automations.event.instructionsPlaceholder")} onChange={(event) => setPrompt(event.target.value)} className="mt-1.5 w-full" />
              </label>
              <label className={LABEL}>{t("automations.event.name")}
                <Input aria-label={t("automations.event.name")} value={name} maxLength={80} placeholder={slug ? `${app}: ${trigger?.name ?? slug}` : ""} onChange={(event) => setName(event.target.value)} className="mt-1.5 w-full" />
              </label>
              <p className={HINT}>{t("automations.event.help")}</p>
            </>
          )}
          {error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("automations.event.cancel")}</Button>
          <Button variant="primary" disabled={working || !toolkit || !slug || !botId || !prompt.trim()} onClick={() => void save()}>{t("automations.event.save")}</Button>
        </div>
      </div>
    </div>
  );
}
