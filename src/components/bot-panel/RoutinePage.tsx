import { useState } from "react";
import { Pause, Pencil, Play, Trash2 } from "lucide-react";

import { automationSentence, automationsFrom, automationStatus, automationSubtitle, STATUS_WORD } from "@/lib/automations";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { Routine } from "@/lib/routines";
import { useStore } from "@/state/store";
import type { Bot } from "@/state/store-types";
import { useAutomationActions } from "../automations/actions";
import { FixButton, StatusMark } from "../automations/parts";
import { AutomationCheckNeed, AutomationRuns, AutomationScript } from "../automations/sections";
import { RoutineEditor } from "../RoutinesPage";
import { Button } from "../ui/Button";
import { ErrorLine } from "../ui/ErrorLine";
import { Card, ColRow } from "./rows";

const LONG_INSTRUCTIONS = 280;

/** One routine of the bot: whether it works, when it runs, what it does, its last runs, and what can be done to it. */
export function RoutinePage({ bot, routine }: { bot: Bot; routine: Routine }) {
  const { state } = useStore();
  const actions = useAutomationActions();
  const [editing, setEditing] = useState(false);
  const [whole, setWhole] = useState(false);
  const automation = automationsFrom({ routines: [routine], webhooks: [], runs: state.routineRuns })[0]!;
  const status = automationStatus(automation);
  const reason = status.state === "done" ? t("automations.reason.done") : status.reason;
  const instructions = automation.instructions.trim();
  const long = instructions.length > LONG_INSTRUCTIONS;
  const edit = () => setEditing(true);
  return (
    <div data-routine-page={routine.id} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-base" data-automation-status={status.state}>
        <StatusMark status={status} />
        <span className={cn("font-medium", status.state === "needs-you" ? "text-warning" : "text-ink")}>{t(STATUS_WORD[status.state])}</span>
        {reason && <span className="min-w-0 text-ink-secondary">{reason}</span>}
        <FixButton automation={automation} status={status} actions={actions} onEdit={edit} />
      </div>
      <p className="text-base text-ink-secondary">{automationSubtitle(automation, bot.name)}</p>
      <div className="grid grid-cols-2 gap-2 *:whitespace-nowrap">
        <Button variant="primary" pending={actions.busy === `run:${routine.id}`} disabled={Boolean(actions.busy)} onClick={() => void actions.runNow(automation)}><Play size={14} />{t("automations.runNow")}</Button>
        {status.state !== "done" && (
          <Button disabled={Boolean(actions.busy)} onClick={() => void actions.toggle(automation)}>
            {automation.enabled ? <Pause size={14} /> : <Play size={14} />}{t(automation.enabled ? "automations.pause" : "automations.resume")}
          </Button>
        )}
        <Button variant="ghost" onClick={edit}><Pencil size={14} />{t("automations.edit")}</Button>
        <Button
          variant="ghost" className="text-danger" disabled={Boolean(actions.busy)}
          onClick={() => void actions.remove(automation, t("automations.deleteConfirm", { sentence: routine.name.trim() || automationSentence(automation, bot.name) }))}
        >
          <Trash2 size={14} />{t("automations.delete")}
        </Button>
      </div>
      {actions.error && <ErrorLine>{actions.error}</ErrorLine>}
      {instructions && (
        <Card label={t("botSettings.simple.instructions")}>
          <ColRow>
            <p dir="auto" className={cn("whitespace-pre-wrap break-words text-base leading-relaxed text-ink", long && !whole && "line-clamp-5")}>{instructions}</p>
            {long && <button type="button" aria-expanded={whole} onClick={() => setWhole(!whole)} className="self-start text-base text-ink-secondary hover:text-ink">{t(whole ? "chat.showLess" : "chat.showMore")}</button>}
          </ColRow>
        </Card>
      )}
      <AutomationScript automation={automation} />
      <AutomationCheckNeed automation={automation} onAsk={() => actions.askForCheck(automation)} />
      <AutomationRuns automation={automation} />
      {editing && <RoutineEditor routine={routine} bots={[bot]} lockedBotId={bot.id} onClose={() => setEditing(false)} />}
    </div>
  );
}
