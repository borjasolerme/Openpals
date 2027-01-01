import { useState } from "react";

import { t } from "@/lib/i18n";
import { routineFinished, routineScheduleState, routinesInOrder } from "@/lib/routine-display";
import type { Routine } from "@/lib/routines";
import type { BotColor } from "@/lib/mascot";
import { scheduleLabel } from "@/lib/schedule-label";
import { BotSwitch, Card, LabelAction, RowText, rowCls } from "./rows";

const FIRST_SHOWN = 3;

function ActiveRoutineHint({ routine }: { routine: Routine }) {
  const schedule = scheduleLabel(routine.schedule);
  if (!routine.failureStreak) return schedule;
  return <><span className="text-danger">{t("routines.lastRunFailed")}</span> · {schedule}</>;
}

/** The bot's routines in its panel: each with its schedule and a switch, the first few until the person asks for the rest. */
export function RoutineRows({ routines, color, onOpenAll, onOpen, onToggle }: {
  routines: readonly Routine[];
  color: BotColor;
  onOpenAll: () => void;
  onOpen: (routine: Routine) => void;
  onToggle: (routine: Routine) => void;
}) {
  const [all, setAll] = useState(false);
  const ordered = routinesInOrder(routines);
  const shown = all ? ordered : ordered.slice(0, FIRST_SHOWN);
  const hidden = ordered.length - shown.length;
  return (
    <Card
      label={t("botSettings.simple.routines")}
      anchor="routines"
      action={<LabelAction data-panel-page="routines" onClick={onOpenAll}>{t("routines.drawer.allRuns")}</LabelAction>}
    >
      {shown.map((routine) => (
        <div key={routine.id} data-panel-row="routine" className={`${rowCls} group/routine relative hover:bg-fill`}>
          <button type="button" data-panel-page={`routine:${routine.id}`} onClick={() => onOpen(routine)} className="min-w-0 flex-1 text-left after:absolute after:inset-0">
            <RowText title={<span className="block truncate">{routine.name}</span>} hint={routine.enabled ? <ActiveRoutineHint routine={routine} /> : routineScheduleState(routine)} />
          </button>
          {!routineFinished(routine) && (
            <BotSwitch
              color={color}
              checked={routine.enabled}
              aria-label={t("routines.toggle", { name: routine.name })}
              onClick={() => onToggle(routine)}
              className="relative opacity-0 transition-opacity duration-fast group-focus-within/routine:opacity-100 group-hover/routine:opacity-100 touch:opacity-100"
            />
          )}
        </div>
      ))}
      {hidden > 0 && (
        <button type="button" data-panel-action="more-routines" onClick={() => setAll(true)} className={`${rowCls} w-full text-left text-base text-ink-secondary hover:bg-fill hover:text-ink md:text-sm`}>
          {t("attach.showMore", { count: hidden })}
        </button>
      )}
    </Card>
  );
}
