import { FileText, Repeat2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { Routine, RoutineRun } from "@/lib/routines";
import { scheduleLabel } from "@/lib/schedule-label";
import { latestRoutineRun, routineDateTime, routineFinished, routineHeldNote, routineNextLabel, routineRunLabel, routineRunTone, routineScheduleState, routinesInOrder } from "@/lib/routine-display";
import type { Bot } from "@/state/store-types";
import { Switch } from "../SettingsPrimitives";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { ErrorLine } from "../ui/ErrorLine";

export function RoutineList({ routines, runs, bots, loading, error, onOpen, onLogs, onToggle }: {
  routines: Routine[];
  runs: RoutineRun[];
  bots?: Bot[];
  loading?: boolean;
  error?: boolean;
  onOpen: (routine: Routine) => void;
  onLogs: (routine: Routine) => void;
  onToggle?: (routine: Routine) => void;
}) {
  const sorted = routinesInOrder(routines);
  return <div className="space-y-3" aria-label={t("routines.list")}>
    {error && <ErrorLine>{t("routines.loadError")}</ErrorLine>}
    {loading && <p role="status" className="flex items-center gap-2 p-3 text-sm text-ink-secondary"><Spinner size={14} />{t("routines.loading")}</p>}
    {!loading && !error && sorted.length === 0 && <div className="rounded-xl border border-dashed border-hairline/50 p-5 text-center text-base text-ink-secondary"><Repeat2 size={20} className="mx-auto mb-2 opacity-60" />{t("routines.empty")}</div>}
    {sorted.map((routine) => {
      const latest = latestRoutineRun(routine.id, runs);
      const bot = bots?.find((candidate) => candidate.id === routine.botId);
      const switched = onToggle !== undefined && !routineFinished(routine);
      return <article key={routine.id} className="rounded-xl border-[0.5px] border-line-subtle bg-composer p-3.5" aria-label={routine.name}>
        <div className="flex items-start gap-2">
          <button type="button" data-panel-page={`routine:${routine.id}`} onClick={() => onOpen(routine)} className="min-w-0 flex-1 text-left hover:text-accent">
            <span className="block truncate text-base font-semibold text-ink">{routine.name}</span>
            <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">{bot && `${bot.name} · `}{scheduleLabel(routine.schedule)}</span>
          </button>
          {switched
            ? <Switch checked={routine.enabled} aria-label={t("routines.toggle", { name: routine.name })} onClick={() => onToggle(routine)} />
            : <span className={cn("shrink-0 rounded-full bg-inset px-2 py-0.5 text-xs", routine.enabled && routine.nextRunAt != null ? "text-accent" : "text-ink-secondary")}>{routineScheduleState(routine)}</span>}
        </div>
        {(switched || routineNextLabel(routine) !== routineScheduleState(routine)) && <div className="mt-2 text-sm text-ink-secondary">{routineNextLabel(routine)}</div>}
        <div className="mt-1 flex items-start justify-between gap-2">
          <div className="min-w-0 text-sm">
            {latest ? <><span className={routineRunTone(latest)}>{t("routines.latestRun", { status: routineRunLabel(latest) })}</span><span className="block text-xs text-ink-secondary">{routineDateTime(latest.finishedAt ?? latest.startedAt ?? latest.scheduledFor)}</span></> : <span className="text-ink-secondary">{t("routines.neverRun")}</span>}
          </div>
          <Button variant="ghost" size="sm" onClick={() => onLogs(routine)} aria-label={t("routines.logsFor", { name: routine.name })} className="shrink-0"><FileText size={12} />{t("routines.logs")}</Button>
        </div>
        {latest && (latest.attention || latest.error || latest.output) && <p className={cn("mt-2 line-clamp-2 whitespace-pre-wrap text-sm leading-relaxed", latest.error ? "text-danger" : "text-ink-secondary")}>{latest.attention || latest.error || latest.output}</p>}
        {!!routine.failureStreak && <p className="mt-2 text-sm text-danger">{t("routines.failureStreak", { count: routine.failureStreak })}</p>}
        {routine.weekRuns && <p className="mt-2 text-sm text-ink-secondary">{t("routines.weekRuns", routine.weekRuns)}</p>}
        {routine.warning && <p className="mt-2 text-sm leading-relaxed text-warning">{routine.warning}</p>}
        {routine.heldFor && <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{routineHeldNote(routine)}</p>}
        {!!routine.skippedRuns && <p className="mt-2 text-sm text-ink-secondary">
          {t("routines.skippedRuns", { count: routine.skippedRuns })}
          {routine.lastSkippedAt != null && <> · {t("routines.lastSkipped", { date: routineDateTime(routine.lastSkippedAt) })}</>}
        </p>}
      </article>;
    })}
  </div>;
}
