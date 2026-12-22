import { useEffect, useState } from "react";
import { Check, Copy, Pause, Pencil, Play, RotateCw, Trash2, X } from "lucide-react";
import { scriptWatch } from "../../../shared/routine-watch-mark";

import { automationStatus, automationSubtitle, capital, lastReceived, lastWhen, runLine, scriptRunText, scriptTestText, scriptUsesText, STATUS_WORD, webhookCalls, type Automation } from "@/lib/automations";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import { isRoutineProblemRun } from "@/lib/routines";
import { loadWebhookCredentials, webhookCredentialStore } from "@/lib/webhook-credentials";
import { useStore } from "@/state/store";
import { useAutomationActions } from "./actions";
import { FixButton, StatusMark } from "./parts";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";

const RECENT = 5;

/** One automation, simply: its sentence, its status, the last five runs (and any failure not seen yet), and what can be
 * done to it. Opening it marks its failed runs seen. */
export function AutomationPanel({ automation, sentence, onClose, onEdit, onDeleted }: {
  automation: Automation;
  sentence: string;
  onClose: () => void;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const { state, dispatch } = useStore();
  const [unseenRunIds] = useState(() => new Set(automation.runs.filter((run) => isRoutineProblemRun(run) && !run.seenAt).map((run) => run.id)));
  const visibleRuns = automation.runs.filter((run, index) => index < RECENT || unseenRunIds.has(run.id) || (isRoutineProblemRun(run) && !run.seenAt));
  useEffect(() => {
    for (const run of automation.runs) if (isRoutineProblemRun(run) && !run.seenAt) dispatch({ type: "markRoutineRunSeen", runId: run.id });
  }, [automation.runs, dispatch]);
  const actions = useAutomationActions();
  const status = automationStatus(automation);
  const webhook = automation.kind === "webhook" ? state.webhooks.find((candidate) => candidate.id === automation.id) : undefined;
  const credential = webhook ? loadWebhookCredentials(webhookCredentialStore())[webhook.id] : undefined;
  const receiving = state.webhookIngress?.available !== false;
  const statusWord = t(STATUS_WORD[status.state]);
  const name = automation.name.trim();
  const botName = state.bots.find((bot) => bot.id === automation.botId)?.name ?? t("routines.unavailableBot");
  const instructions = automation.instructions.trim();
  const watch = scriptWatch(automation.script);
  const reason = status.state === "done" ? t("automations.reason.done") : status.reason;
  const calls = webhook ? webhookCalls(webhook.id, state.webhookAttempts) : [];
  const received = webhook ? lastReceived(webhook, state.webhookAttempts) : null;
  const [openCall, setOpenCall] = useState<string | null>(null);
  // Shown only on Show: More is opened for Recent calls, often on a shared screen.
  const [secretShown, setSecretShown] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);
  const copySecret = async (secret: string) => {
    if (await copyText(secret) !== "copied") { actions.setError(t("automations.address.copyFailed")); return; }
    setSecretCopied(true);
    setTimeout(() => setSecretCopied(false), 1_800);
  };

  return (
    <aside aria-label={t("automations.panel.label")} className="flex h-full w-[min(380px,100vw)] shrink-0 flex-col border-l border-hairline/40 bg-panel">
      <div className="flex items-start gap-3 border-b border-hairline/40 px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold leading-snug text-ink">{name || sentence}</h2>
          {name && <p className="mt-0.5 text-base text-ink-secondary">{automationSubtitle(automation, botName)}</p>}
        </div>
        <IconButton onClick={onClose} label={t("automations.panel.close")} icon={<X size={16} />} />
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <div className="flex flex-wrap items-center gap-2 text-base" data-automation-status={status.state}>
          <StatusMark status={status} />
          <span className={cn("font-medium", status.state === "needs-you" ? "text-warning" : "text-ink")}>{statusWord}</span>
          {reason && <span className="min-w-0 text-ink-secondary">{reason}</span>}
          <FixButton automation={automation} status={status} actions={actions} onEdit={onEdit} />
        </div>

        {webhook && (
          <section className="rounded-xl border border-hairline/45 bg-inset/50 p-3.5">
            <h3 className="text-base font-medium text-ink">{t("automations.address.title")}</h3>
            <Button variant="primary" size="lg" disabled={Boolean(actions.busy) || !receiving} onClick={() => void actions.copyAddress(webhook.id)} className="mt-2.5">
              {actions.copied === webhook.id ? <Check size={14} /> : <Copy size={14} />}
              {actions.copied === webhook.id ? t("automations.address.copied") : t("automations.address.copy")}
            </Button>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{receiving ? t("automations.address.keepOpen") : t("automations.address.unavailable")}</p>
            <details className="mt-2.5 text-sm text-ink-secondary">
              <summary className="cursor-pointer select-none font-medium text-ink-secondary hover:text-ink">{t("automations.more")}</summary>
              <div className="mt-2 space-y-2 leading-relaxed">
                {received && (
                  <section aria-label={t("automations.received.title")}>
                    <p className="font-medium text-ink">{t("automations.received.title")} · {lastWhen(received.at)}</p>
                    <p className="mt-0.5">{t("automations.received.help")}</p>
                    <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-inset px-2.5 py-2 font-mono text-xs text-ink">{received.preview.slice(0, 1_000)}</pre>
                  </section>
                )}
                <section aria-label={t("automations.calls.title")}>
                  <p className="font-medium text-ink">{t("automations.calls.title")}</p>
                  {calls.length === 0 ? <p className="mt-0.5">{t("automations.calls.none")}</p> : (
                    <ul className="mt-1 space-y-0.5">{calls.map((call) => (
                      <li key={call.id} data-call={call.ok ? "ok" : "refused"}>
                        <button type="button" aria-expanded={openCall === call.id} onClick={() => setOpenCall((current) => (current === call.id ? null : call.id))} className="flex w-full items-baseline gap-2 rounded-md px-1.5 py-1 text-left hover:bg-fill">
                          <span className="shrink-0">{capital(lastWhen(call.at))}</span>
                          <span className={cn("shrink-0 font-semibold", call.ok ? "text-success" : "text-danger")}>{call.ok ? "✓" : "✗"}</span>
                          <span className="min-w-0 truncate text-ink">{call.reason}</span>
                        </button>
                        {openCall === call.id && <pre className="mx-1.5 mb-1 whitespace-pre-wrap break-all rounded-md bg-inset px-2 py-1.5 font-mono text-xs text-ink">{call.preview || t("automations.calls.empty")}</pre>}
                      </li>
                    ))}</ul>
                  )}
                </section>
                <p className="font-medium text-ink">{t("automations.address.showSecret")}</p>
                {credential ? (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1" data-secret={secretShown ? "shown" : "masked"}>
                    <span className="min-w-0 break-all font-mono text-xs">{t("automations.address.secret", { secret: secretShown ? credential.secret : "••••••••" })}</span>
                    <Button variant="ghost" size="sm" aria-label={t(secretShown ? "automations.address.hideSecretLabel" : "automations.address.showSecretLabel")} onClick={() => setSecretShown((shown) => !shown)}>{t(secretShown ? "automations.address.hideSecret" : "automations.address.revealSecret")}</Button>
                    <Button variant="ghost" size="sm" aria-label={t("automations.address.copySecretLabel")} onClick={() => void copySecret(credential.secret)}>{secretCopied ? t("automations.address.copied") : t("automations.address.copySecret")}</Button>
                  </div>
                ) : <p className="break-all font-mono text-xs">{t("automations.address.secretUnknown")}</p>}
                <p>{t("automations.address.header")}</p>
                {webhook.eventTypes?.length ? <p>{t("automations.address.events", { events: webhook.eventTypes.join(", ") })}</p> : null}
                <Button disabled={Boolean(actions.busy)} onClick={() => { if (window.confirm(t("automations.address.replaceConfirm"))) void actions.copyAddress(webhook.id, true); }}><RotateCw size={12} />{t("automations.address.replace")}</Button>
              </div>
            </details>
          </section>
        )}

        {name && instructions && <p data-testid="automation-instructions" className="whitespace-pre-wrap break-words text-base leading-relaxed text-ink">{instructions}</p>}

        {automation.script && (
          <section data-automation-script={automation.scriptRun?.outcome ?? "never"} className="rounded-xl border border-hairline/45 bg-inset/50 p-3.5 text-sm text-ink-secondary">
            <h3 className="text-base font-medium text-ink">{t(watch ? "automations.watch.title" : "automations.script.title")}</h3>
            <p className="mt-0.5">{t(watch ? "automations.watch.help" : "automations.script.help")}</p>
            <p className={cn("mt-1.5", automation.scriptRun?.outcome === "failed" ? "text-danger" : "text-ink")}>{scriptRunText(automation.scriptRun)}</p>
            <p className="mt-0.5">{scriptUsesText(automation.script.uses)}</p>
            {automation.scriptTest && (
              <div data-automation-script-test={automation.scriptTest.ok ? "ok" : "failed"} className="mt-2">
                <p className={cn("font-medium", automation.scriptTest.ok ? "text-ink" : "text-danger")}>{scriptTestText(automation.scriptTest)}</p>
                {(automation.scriptTest.returned ?? automation.scriptTest.error) && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-inset px-2.5 py-2 font-mono text-sm text-ink">{automation.scriptTest.returned ?? automation.scriptTest.error}</pre>}
                {automation.scriptTest.output && <>
                  <p className="mt-1.5 font-medium text-ink">{t("automations.script.test.console")}</p>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-inset px-2.5 py-2 font-mono text-sm text-ink">{automation.scriptTest.output.slice(0, 4_000)}</pre>
                </>}
              </div>
            )}
            <details className="mt-2">
              <summary className="cursor-pointer select-none font-medium hover:text-ink">{t(watch ? "automations.watch.show" : "automations.script.show")}</summary>
              <pre className="mt-1.5 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-inset px-2.5 py-2 font-mono text-sm text-ink">{watch ? JSON.stringify(watch, null, 2) : automation.script.code}</pre>
              {automation.scriptRun?.output && <>
                <p className="mt-2 font-medium text-ink">{t("automations.script.output")}</p>
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-inset px-2.5 py-2 font-mono text-sm text-ink">{automation.scriptRun.output.slice(0, 4_000)}</pre>
              </>}
            </details>
          </section>
        )}

        <section>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-ink-tertiary">{t("automations.panel.recent")}</h3>
          {automation.runs.length === 0
            ? <p className="text-base text-ink-secondary">{t("automations.panel.noRuns")}</p>
            : <ul className="space-y-1">{visibleRuns.map((run) => {
              const line = runLine(run);
              return (
                <li key={run.id}>
                  <div className="flex w-full items-baseline gap-2 px-2 py-1.5 text-base">
                    <span className="shrink-0 text-ink-secondary">{line.when}</span>
                    <span className={cn("shrink-0 font-semibold", line.mark === "✓" ? "text-success" : line.mark === "✗" ? "text-danger" : "text-warning")}>{line.mark}</span>
                    <span className="min-w-0 truncate text-ink">{line.text}</span>
                  </div>
                </li>
              );
            })}</ul>}
        </section>
        {actions.error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{actions.error}</p>}
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-hairline/40 px-5 py-3.5">
        <Button variant="primary" size="lg" disabled={Boolean(actions.busy)} onClick={() => void actions.runNow(automation)}><Play size={14} />{actions.busy === `run:${automation.id}` ? t("automations.starting") : t("automations.runNow")}</Button>
        {status.state !== "done" && <Button size="lg" disabled={Boolean(actions.busy)} onClick={() => void actions.toggle(automation)}>{automation.enabled ? <Pause size={14} /> : <Play size={14} />}{automation.enabled ? t("automations.pause") : t("automations.resume")}</Button>}
        <Button variant="ghost" size="lg" onClick={onEdit}><Pencil size={14} />{t("automations.edit")}</Button>
        <Button variant="ghost" size="lg" disabled={Boolean(actions.busy)} onClick={() => void actions.remove(automation, t("automations.deleteConfirm", { sentence })).then((gone) => { if (gone) onDeleted(); })} className="text-danger"><Trash2 size={14} />{t("automations.delete")}</Button>
      </div>
    </aside>
  );
}
