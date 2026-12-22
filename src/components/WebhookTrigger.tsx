// The editor for an automation that runs when another app sends something: who does it and what it does, with the
// rest under More. The words a person sees never say webhook, endpoint or payload.
import { useState } from "react";
import { Cloud, Laptop } from "lucide-react";

import { BotAvatar } from "@/components/Avatar";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { boatCapableEngine } from "@/lib/remote-desktop";
import type { RoutineRunOn } from "@/lib/routines";
import { WEBHOOK_DEFAULT_MAX_PENDING_RUNS, WEBHOOK_MAX_PENDING_RUNS_LIMIT, webhookActivationDefaults, webhookMaxPendingRunsInput, type WebhookCredential, type WebhookTrigger, type WebhookTriggerInput } from "@/lib/webhooks";
import { api, useStore } from "@/state/store";
import type { Bot } from "@/state/store-types";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogPanel } from "@/components/ui/Dialog";
import { Input, TextArea } from "@/components/ui/Input";

/** A name when the person gives none: the instructions' first words, or the bot's. */
function suggestedName(prompt: string, bot?: Bot) {
  const first = prompt.trim().split(/[.!?\n]/)[0]?.trim().slice(0, 60);
  return first || `${bot?.name ?? "Bot"} automation`;
}


export function WebhookEditor({ webhook, bots, initialBotId, onClose, onCredential }: { webhook?: WebhookTrigger; bots: Bot[]; initialBotId?: string; onClose: () => void; onCredential: (credential: WebhookCredential, webhookId: string) => void }) {
  const { state, dispatch } = useStore();
  const [botId, setBotId] = useState(webhook?.botId ?? (initialBotId && bots.some((bot) => bot.id === initialBotId) ? initialBotId : bots[0]?.id) ?? "");
  const [name, setName] = useState(webhook?.name ?? "");
  const [prompt, setPrompt] = useState(webhook?.prompt ?? "");
  const [runOn, setRunOn] = useState<RoutineRunOn>(webhook?.runOn ?? "maus");
  const [eventTypes, setEventTypes] = useState((webhook?.eventTypes ?? []).join(", "));
  const [maxPendingRuns, setMaxPendingRuns] = useState(webhook?.maxPendingRuns?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const cloudReady = Boolean(state.config?.box.configured && boatCapableEngine(state.instances, bots.find((bot) => bot.id === botId)?.modelSelection.instanceId)?.snapshot.state === "available");

  const save = async () => {
    const bot = bots.find((candidate) => candidate.id === botId);
    const pendingLimit = webhookMaxPendingRunsInput(maxPendingRuns);
    if (pendingLimit === undefined) {
      setError(t("automations.editor.app.limitError", { max: WEBHOOK_MAX_PENDING_RUNS_LIMIT }));
      return;
    }
    const input: WebhookTriggerInput = { name: name.trim() || suggestedName(prompt, bot), prompt: prompt.trim(), botId, runOn, ...webhookActivationDefaults(webhook), eventTypes: eventTypes.split(",").map((value) => value.trim()).filter(Boolean), maxPendingRuns: pendingLimit };
    setSaving(true);
    setError("");
    try {
      const response = await api(webhook ? `/api/webhooks/${webhook.id}` : "/api/webhooks", { method: webhook ? "PATCH" : "POST", body: JSON.stringify(input) });
      dispatch({ type: "webhookPatched", webhook: response.webhook });
      onClose();
      if (response.credential) onCredential(response.credential, response.webhook.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose}>
      {(panelRef, close) => <DialogPanel ref={panelRef} size="lg">
        <DialogHeader title={webhook ? t("automations.editor.app.editTitle") : t("automations.editor.app.title")} description={t("automations.editor.app.subtitle")} onClose={close} closeLabel={t("automations.newBox.cancel")} />
        <DialogBody className="space-y-5">
          <div>
            <div className="mb-2 text-base font-medium text-ink">{t("automations.editor.app.who")}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{bots.map((bot) => (
              <button key={bot.id} type="button" onClick={() => setBotId(bot.id)} className={cn("flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left", botId === bot.id ? "border-accent/70 bg-accent/10" : "border-hairline/50 bg-fill-subtle hover:bg-fill")}>
                <BotAvatar bot={bot} state={botId === bot.id ? "happy" : "idle"} size={32} animated={false} /><span className="min-w-0 flex-1 truncate text-base font-medium text-ink">{bot.name}</span>
              </button>
            ))}</div>
          </div>
          <label className="block">
            <span className="mb-2 block text-base font-medium text-ink">{t("automations.editor.app.what")}</span>
            <TextArea autoFocus value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} placeholder={t("automations.editor.app.whatPlaceholder")} className="leading-relaxed" />
          </label>
          <details className="rounded-xl border border-hairline/45 bg-inset/45 px-4 py-3">
            <summary className="cursor-pointer text-base font-medium text-ink">{t("automations.more")}</summary>
            <div className="mt-4 space-y-4">
              <label className="block"><span className="mb-1.5 block text-sm font-medium text-ink-secondary">{t("automations.editor.app.name")}</span><Input value={name} onChange={(event) => setName(event.target.value)} placeholder={suggestedName(prompt, bots.find((bot) => bot.id === botId))} /></label>
              <div>
                <div className="mb-2 text-sm font-medium text-ink-secondary">{t("automations.editor.app.runOn")}</div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setRunOn("maus")} className={cn("flex items-center gap-2 rounded-xl border p-3 text-left text-base font-medium text-ink", runOn === "maus" ? "border-accent/70 bg-accent/10" : "border-hairline/50 bg-fill-subtle hover:bg-fill")}><Laptop size={14} />{t("automations.editor.app.thisComputer")}</button>
                  <button type="button" disabled={!cloudReady && runOn !== "cloud"} onClick={() => setRunOn("cloud")} className={cn("flex items-center gap-2 rounded-xl border p-3 text-left text-base font-medium text-ink disabled:cursor-not-allowed disabled:opacity-45", runOn === "cloud" ? "border-accent/70 bg-accent/10" : "border-hairline/50 bg-fill-subtle hover:bg-fill")}><Cloud size={14} />{t("automations.editor.app.cloud")}</button>
                </div>
              </div>
              <label className="block"><span className="mb-1.5 block text-sm font-medium text-ink-secondary">{t("automations.editor.app.events")}</span><Input value={eventTypes} onChange={(event) => setEventTypes(event.target.value)} placeholder="push, workflow_run" /><span className="mt-1.5 block text-xs text-ink-secondary">{t("automations.editor.app.eventsHelp")}</span></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium text-ink-secondary">{t("automations.editor.app.limit")}</span><Input type="number" inputMode="numeric" min={1} max={WEBHOOK_MAX_PENDING_RUNS_LIMIT} step={1} value={maxPendingRuns} onChange={(event) => setMaxPendingRuns(event.target.value)} placeholder={String(WEBHOOK_DEFAULT_MAX_PENDING_RUNS)} /><span className="mt-1.5 block text-xs text-ink-secondary">{t("automations.editor.app.limitHelp", { count: WEBHOOK_DEFAULT_MAX_PENDING_RUNS })}</span></label>
            </div>
          </details>
          {error && <div className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm text-danger">{error}</div>}
        </DialogBody>
        <DialogFooter>
          <Button onClick={close}>{t("automations.newBox.cancel")}</Button>
          <Button variant="primary" disabled={!botId} pending={saving} onClick={() => void save()}>{webhook ? t("automations.editor.app.save") : t("automations.editor.app.create")}</Button>
        </DialogFooter>
      </DialogPanel>}
    </Dialog>
  );
}
