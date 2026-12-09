import { useId, useLayoutEffect, useRef, useState } from "react";
import { Check, Loader2, Target } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import type { Message } from "@/state/store-types";
import type { GoalRunStep, GroupGoalRunCardData } from "../../shared/group-goal-run";

const DETAIL_LIMIT = 280;
const STEPS_WHILE_WORKING = 4;
const STEPS_WHEN_ENDED = 2;

type Status = GroupGoalRunCardData["status"];

const STATUS: Record<Status, { label: LocaleKey; pill: string }> = {
  working: { label: "goalRun.status.working", pill: "bg-accent/10 text-accent" },
  completed: { label: "goalRun.status.completed", pill: "bg-success/10 text-success" },
  "needs-input": { label: "goalRun.status.needsInput", pill: "bg-warning/10 text-warning" },
  blocked: { label: "goalRun.status.blocked", pill: "bg-warning/10 text-warning" },
  "limit-reached": { label: "goalRun.status.limitReached", pill: "bg-warning/10 text-warning" },
  paused: { label: "goalRun.status.paused", pill: "bg-warning/10 text-warning" },
  stopped: { label: "goalRun.status.stopped", pill: "bg-fill text-ink-secondary" },
  failed: { label: "goalRun.status.failed", pill: "bg-danger/10 text-danger" },
};

function compact(value: string | undefined, limit: number): string {
  const clean = value?.replace(/\s+/g, " ").trim() ?? "";
  return clean.length > limit ? `${clean.slice(0, limit - 1).trimEnd()}…` : clean;
}

function StepRow({ number, running = false, children }: { number: number; running?: boolean; children: string }) {
  return (
    <li className="flex items-start gap-2 text-base leading-snug">
      <span className="flex h-5 w-4 shrink-0 items-center justify-center">
        {running
          ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin text-accent" />
          : <Check aria-hidden="true" className="size-3.5 text-ink-tertiary" />}
      </span>
      <span className="w-4 shrink-0 text-end text-sm/5 text-ink-tertiary tabular-nums">{number}</span>
      <span dir="auto" className={cn("min-w-0 break-words", running ? "text-ink" : "text-ink-secondary")}>{children}</span>
    </li>
  );
}

function GoalText({ goal }: { goal: string }) {
  const id = useId();
  const box = useRef<HTMLParagraphElement>(null);
  const [full, setFull] = useState(false);
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (element && !full) setClamped(element.scrollHeight > element.clientHeight + 1);
  }, [goal, full]);
  return (
    <>
      <p id={id} ref={box} dir="auto" className={cn("mt-2 whitespace-pre-wrap break-words text-lg leading-relaxed text-ink", !full && "line-clamp-3")}>
        {goal}
      </p>
      {(clamped || full) && (
        <button type="button" aria-controls={id} aria-expanded={full} onClick={() => setFull(!full)}
          className="mt-0.5 text-sm text-accent-text hover:underline">
          {t(full ? "goalRun.showLess" : "goalRun.showFull")}
        </button>
      )}
    </>
  );
}

function stepText(step: GoalRunStep): string {
  return compact(step.text, DETAIL_LIMIT) || t("goalRun.stepUntitled");
}

/** `solo` is a one-on-one chat's run, where the bot works alone. */
export function GoalRunCard({ message, solo = false }: { message: Message; solo?: boolean }) {
  const titleId = useId();
  const [allSteps, setAllSteps] = useState(false);
  const run = message.goalRun;
  if (!run) {
    const fallback = compact(message.text, DETAIL_LIMIT);
    return fallback ? (
      <div className="w-fit max-w-[min(var(--chat-bubble-max),var(--chat-card-pct))] rounded-2xl bg-card px-4 py-2.5 text-lg leading-relaxed text-ink">
        {fallback}
      </div>
    ) : null;
  }

  const working = run.status === "working";
  const status = STATUS[run.status];
  const label = t(status.label);
  const steps = run.steps ?? [];
  const kept = working ? STEPS_WHILE_WORKING : STEPS_WHEN_ENDED;
  const shown = allSteps ? steps : steps.slice(-kept);
  const hidden = steps.length - shown.length;
  const detail = compact(run.detail, DETAIL_LIMIT);
  const doing = working ? compact(run.doing, DETAIL_LIMIT) : "";
  const stepCount = Math.max(run.turnCount, steps.length);

  return (
    <article aria-labelledby={titleId} data-status={run.status} className="chat-card w-full max-w-170 px-4 py-3">
      <div className="flex items-center gap-2">
        <Target aria-hidden="true" className="size-4 shrink-0 text-ink-tertiary" />
        <h3 id={titleId} className="text-base font-medium text-ink">{t(solo ? "goalRun.title" : "goalRun.teamTitle")}</h3>
        <span role="status" className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-medium", status.pill)}>
          {working && <Loader2 aria-hidden="true" className="size-3 animate-spin" />}
          {label}
        </span>
      </div>
      <GoalText goal={run.goal.trim() || t("goalRun.title")} />
      {(shown.length > 0 || doing) && (
        <ol aria-label={t("goalRun.steps")} className="mt-3 flex flex-col gap-1.5">
          {shown.map((step) => <StepRow key={step.turn} number={step.turn}>{stepText(step)}</StepRow>)}
          {doing && <StepRow number={(steps.at(-1)?.turn ?? 0) + 1} running>{doing}</StepRow>}
        </ol>
      )}
      {hidden > 0 && (
        <button type="button" onClick={() => setAllSteps(true)} className="mt-1 text-sm text-accent-text hover:underline">
          {t("goalRun.showAllSteps", { count: steps.length })}
        </button>
      )}
      {detail && <p dir="auto" className="mt-2 line-clamp-3 text-base leading-relaxed text-ink-secondary">{detail}</p>}
      {!working && <p className="mt-2 text-sm text-ink-tertiary">{t(stepCount === 1 ? "goalRun.stepsOne" : "goalRun.stepsMany", { count: stepCount })}</p>}
    </article>
  );
}

export function GoalRunRow({ message }: { message: Message }) {
  return (
    <div className="flex justify-start">
      <GoalRunCard message={message} solo />
    </div>
  );
}
