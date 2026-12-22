import { useEffect, useState } from "react";
import { scriptWatch } from "../../../shared/routine-watch-mark";

import { runLine, scriptRunText, scriptTestText, scriptUsesText, type Automation } from "@/lib/automations";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { isRoutineProblemRun } from "@/lib/routines";
import { useStore } from "@/state/store";
import { Button } from "../ui/Button";

const RECENT = 5;

/** The code that decides whether the bot wakes: how it last ran, what it may use, and the code itself on asking. */
export function AutomationScript({ automation }: { automation: Automation }) {
  if (!automation.script) return null;
  const watch = scriptWatch(automation.script);
  return (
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
  );
}

/** For an automation with no check: why, and, when its week mostly found nothing, asking its bot for one. */
export function AutomationCheckNeed({ automation, onAsk }: { automation: Automation; onAsk: () => void }) {
  if (automation.script || (!automation.noCheck && !automation.idleRuns)) return null;
  return (
    <section data-automation-check-need={automation.idleRuns ? "idle" : "reason"} className="rounded-xl border border-hairline/45 bg-inset/50 p-3.5 text-sm text-ink-secondary">
      {automation.idleRuns && <>
        <h3 className="text-base font-medium text-ink">{t("automations.idle.title")}</h3>
        <p className="mt-0.5">{t("automations.idle.body", { ...automation.idleRuns })}</p>
      </>}
      {automation.noCheck && <p dir="auto" className={cn(automation.idleRuns && "mt-1.5")}>{t("automations.noCheck", { reason: automation.noCheck })}</p>}
      {automation.idleRuns && <Button size="sm" onClick={onAsk} className="mt-2.5">{t("automations.idle.ask")}</Button>}
    </section>
  );
}

/** The last five runs and any failure not seen yet; showing them marks the failures seen. */
export function AutomationRuns({ automation }: { automation: Automation }) {
  const { dispatch } = useStore();
  const [unseenRunIds] = useState(() => new Set(automation.runs.filter((run) => isRoutineProblemRun(run) && !run.seenAt).map((run) => run.id)));
  const visibleRuns = automation.runs.filter((run, index) => index < RECENT || unseenRunIds.has(run.id) || (isRoutineProblemRun(run) && !run.seenAt));
  useEffect(() => {
    for (const run of automation.runs) if (isRoutineProblemRun(run) && !run.seenAt) dispatch({ type: "markRoutineRunSeen", runId: run.id });
  }, [automation.runs, dispatch]);

  return (
    <section>
      <h3 className="mb-2 text-base text-ink-secondary">{t("automations.panel.recent")}</h3>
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
  );
}
