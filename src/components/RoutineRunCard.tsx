import { ChevronDown, Loader2, Zap } from "lucide-react";

import { cn } from "@/lib/cn";
import { routineDateTime } from "@/lib/routine-display";
import { t } from "@/lib/i18n";
import { liveCardKind } from "../../shared/live-approval";
import type { AutomationLine, RoutineRunCardData } from "../../shared/routine-run";
import { formatTime, useStore } from "@/state/store";
import type { Message } from "@/state/store-types";

const DETAIL_LIMIT = 280;

type RunCopy = { label: string; tone: string; dot: string };

const QUIET = { tone: "text-ink-secondary", dot: "bg-ink-tertiary" };
const DONE = { tone: "text-ink-secondary", dot: "bg-success" };
const WARN = { tone: "text-warning", dot: "bg-warning" };
const BAD = { tone: "text-danger", dot: "bg-danger" };

const STATUS = {
  queued: QUIET,
  running: { tone: "text-accent", dot: "bg-accent" },
  waiting: WARN,
  completed: DONE,
  failed: BAD,
  cancelled: QUIET,
  missed: BAD,
} satisfies Record<RoutineRunCardData["status"], Omit<RunCopy, "label">>;

const GOAL = {
  completed: DONE,
  "needs-input": WARN,
  blocked: BAD,
  "limit-reached": WARN,
  paused: WARN,
  stopped: QUIET,
  failed: BAD,
} satisfies Record<NonNullable<RoutineRunCardData["goalStatus"]>, Omit<RunCopy, "label">>;

function runCopy(run: RoutineRunCardData): RunCopy {
  if (run.goalStatus) return { label: t(`routines.goal.${run.goalStatus}`), ...GOAL[run.goalStatus] };
  if (run.status === "queued" && run.deferredAt != null) return { label: t("routines.run.deferred"), ...WARN };
  return { label: t(`routines.status.${run.status}`), ...STATUS[run.status] };
}

function compactDetail(value: string | undefined): string {
  const clean = value?.replace(/\s+/g, " ").trim() ?? "";
  return clean.length > DETAIL_LIMIT ? `${clean.slice(0, DETAIL_LIMIT - 1).trimEnd()}…` : clean;
}

function runDetail(run: RoutineRunCardData): string {
  return compactDetail(run.status === "failed" || run.status === "missed" ? (run.error ?? run.summary) : (run.summary ?? run.error));
}

type Run = Message & { routineRun: RoutineRunCardData };

function RunHead({ message, copy }: { message: Run; copy: RunCopy }) {
  const run = message.routineRun;
  const at = run.scheduledFor ?? message.at;
  return <>
    {run.status === "running" && !run.goalStatus
      ? <Loader2 aria-hidden="true" className="size-3 shrink-0 animate-spin text-accent" />
      : <span aria-hidden="true" className={cn("mx-0.5 size-2 shrink-0 rounded-full", copy.dot)} />}
    <h3 className="min-w-0 truncate text-lg font-medium text-ink">{run.routineName}</h3>
    <span aria-live="polite" className={cn("shrink-0 text-sm font-medium", copy.tone)}>{copy.label}</span>
    <time dateTime={new Date(at).toISOString()} className="ms-auto shrink-0 ps-2 text-sm tabular-nums text-ink-tertiary">{routineDateTime(at)}</time>
  </>;
}

function RunBody({ run, detail }: { run: RoutineRunCardData; detail: string }) {
  return <div className="px-4 pb-3 ps-9.5">
    <p className="text-base leading-relaxed text-ink-secondary">{detail}</p>
    {run.status === "completed" && run.summary && run.summary.length > DETAIL_LIMIT && <details className="mt-2 text-sm text-ink-secondary">
      <summary className="cursor-pointer font-medium text-ink-secondary hover:text-ink">{t("routines.results.showReport")}</summary>
      <p className="mt-2 whitespace-pre-wrap leading-relaxed">{run.summary}</p>
    </details>}
  </div>;
}

const HEAD = "flex min-h-11 items-center gap-2.5 px-4 py-2";

function RunRow({ message, folds, anchor }: { message: Run; folds: boolean; anchor: boolean }) {
  const run = message.routineRun;
  const copy = runCopy(run);
  const detail = runDetail(run);
  return (
    <li data-mid={anchor ? message.id : undefined}>
      <div role="group" aria-label={t("routines.run.label", { name: run.routineName, status: copy.label })}>
        {folds && detail
          ? <details className="group/run">
            <summary className={cn(HEAD, "cursor-pointer list-none hover:bg-fill-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden")}>
              <RunHead message={message} copy={copy} />
              <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-ink-tertiary transition-transform duration-fast group-open/run:rotate-180" />
            </summary>
            <RunBody run={run} detail={detail} />
          </details>
          : <>
            <div className={HEAD}><RunHead message={message} copy={copy} /></div>
            {detail && <RunBody run={run} detail={detail} />}
          </>}
      </div>
    </li>
  );
}

const hasRun = (message: Message): message is Run => Boolean(message.routineRun);

export function RoutineRunList({ runs }: { runs: readonly Message[] }) {
  const listed = runs.filter(hasRun);
  if (listed.length === 0) {
    const fallback = compactDetail(runs[0]?.text);
    return fallback ? (
      <div className="w-fit max-w-[min(var(--chat-bubble-max),var(--chat-card-pct))] rounded-2xl bg-card px-4 py-2.5 text-lg leading-relaxed text-ink">
        {fallback}
      </div>
    ) : null;
  }
  return (
    <section aria-label={t("routines.run.list")} className="chat-card w-full max-w-170 overflow-hidden">
      <ul className="divide-y divide-line-subtle">
        {listed.map((message, index) => <RunRow key={message.id} message={message} folds={listed.length > 1} anchor={index > 0} />)}
      </ul>
    </section>
  );
}

export function RoutineRunCard({ message }: { message: Message }) {
  return <RoutineRunList runs={[message]} />;
}

/** Above a line an automation run wrote in a chat: which automation, when, and whether it needs the person. */
export function AutomationCaption({ message, line, botId }: { message: Message; line: AutomationLine; botId: string }) {
  const { state } = useStore();
  const asking = line.needsYou === true && (message.card ? liveCardKind(message.card) !== null : line.copyOf !== undefined ||
    !state.bots.find((bot) => bot.id === botId)?.messages.some((later) => later.role === "user" && later.at > message.at));
  const tone = line.partial ? "text-warning" : line.failed ? "text-danger" : asking ? "text-warning" : "text-accent";
  return (
    <div data-automation-caption={line.runId} className="-mb-2 flex min-w-0 items-center gap-1.5 pl-0.5 text-xs text-ink-tertiary">
      <Zap aria-hidden="true" size={12} className={cn("shrink-0", tone)} />
      <span className="truncate font-medium text-ink-secondary">{line.name}</span>
      <time className="shrink-0" dateTime={new Date(line.scheduledFor).toISOString()}>· {formatTime(line.scheduledFor)}</time>
      {(line.failed || asking) && <span className={cn("shrink-0", tone)}>· {t(line.partial ? "chat.automation.partial" : line.failed ? "chat.automation.failed" : "chat.automation.needsYou")}</span>}
    </div>
  );
}
