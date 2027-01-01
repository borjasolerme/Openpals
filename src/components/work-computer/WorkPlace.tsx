import { useState } from "react";
import { Globe, Monitor, Plus } from "lucide-react";
import { t } from "@/lib/i18n";
import { useLendHere } from "@/lib/lend-here";
import { useThisComputerName } from "@/lib/place";
import {
  forgetWorkComputer, renameWorkComputer, sameChoice, serverMachine, useWorkComputers, workChoiceLabel, workChoiceOf, workComputerNote,
  workComputerState, workPatch, type WorkChoice, type WorkComputer, type WorkPatch,
} from "@/lib/work-computers";
import type { Bot } from "@/state/store-types";
import { Card, LabelAction, NavRow, TrashButton, rowCls } from "../bot-panel/rows";
import { ConfirmDialog } from "../ConfirmDialog";
import { Input } from "../ui/Input";
import { AddComputerGuide } from "./AddComputerGuide";
import { HereRow } from "./HereRow";
import { PlaceRow } from "./PlaceRow";

const FIXES = {
  chrome: { label: "workPlace.fix.chrome", how: "workPlace.fix.chromeHow" },
  screen: { label: "workPlace.fix.screen", how: "workPlace.fix.screenHow" },
} as const;

/** One lent computer while editing: its name, saved when the field is left or Enter pressed, and Remove. */
function EditableComputer({ computer, onRename, onRemove }: { computer: WorkComputer; onRename: (name: string) => void; onRemove: () => void }) {
  const [name, setName] = useState(computer.name);
  const save = () => { const next = name.trim(); if (next && next !== computer.name) onRename(next); else setName(computer.name); };
  return (
    <div className={rowCls} data-work-place-edit={computer.id}>
      <div className="min-w-0 flex-1">
        <Input aria-label={t("workPlace.nameLabel", { name: computer.name })} value={name} maxLength={120} className="w-full"
          onChange={(event) => setName(event.target.value)} onBlur={save}
          onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { setName(computer.name); event.currentTarget.blur(); } }} />
        <div className="mt-1 text-base text-ink-secondary">{t(`workComputer.mac.state.${workComputerState(computer)}`)}</div>
      </div>
      <TrashButton data-panel-action="remove-computer" label={t("workPlace.remove", { name: computer.name })} onClick={onRemove} />
    </div>
  );
}

function LentRow({ computer, checked, onChoose }: { computer: WorkComputer; checked: boolean; onChoose: () => void }) {
  const [helping, setHelping] = useState(false);
  const note = workComputerNote(computer);
  const fix = note.kind === "fix" ? { kind: note.fix, ...FIXES[note.fix] } : null;
  const hint = fix
    ? <button type="button" aria-expanded={helping} onClick={() => setHelping((open) => !open)} data-work-place-fix={fix.kind} className="text-accent-text hover:underline">{t(fix.label)}</button>
    : note.kind === "state" ? t(`workComputer.mac.state.${note.state}`) : t("workPlace.can.screen");
  return (
    <PlaceRow choice={computer.id} icon={Monitor} title={computer.name} hint={hint} checked={checked} onChoose={onChoose}>
      {fix && helping && <p role="status" className="px-3.5 pb-1.5 text-base leading-snug text-ink-secondary md:px-2 md:text-sm" data-work-place-help>{t(fix.how, { name: computer.name })}</p>}
    </PlaceRow>
  );
}

/**
 * Where a bot works, as one list: the server by its own name, then the computer the person is on, each other computer lent
 * to it by its own name, and Add. A lent computer that is the server's own machine shows once, in the server's place. A
 * place set elsewhere (this computer, a bot's own cloud computer, none) shows checked so the list stays true, but is not
 * offered.
 */
export function WorkPlaceChooser({ value, onChange }: { value: WorkChoice; onChange: (choice: WorkChoice) => void }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<WorkComputer | null>(null);
  const [error, setError] = useState("");
  const { computers, refresh } = useWorkComputers(true);
  const serverName = useThisComputerName(true);
  const lend = useLendHere({ computers, refresh });
  const lent = (computers ?? []).filter((computer) => computer.lent || (value.kind === "mac" && value.id === computer.id));
  const ownMachine = serverMachine(serverName, lent);
  const others = lent.filter((computer) => computer.id !== lend?.id);
  const showServer = !ownMachine || value.kind === "server";
  const failed = (cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause));
  const rename = (id: string, name: string) => { setError(""); void renameWorkComputer(id, name).then(refresh, failed); };
  const remove = (computer: WorkComputer) => { setRemoving(null); setError(""); void forgetWorkComputer(computer.id).then(refresh, failed); };
  const lentRow = (computer: WorkComputer) => (
    <LentRow key={computer.id} computer={computer} checked={value.kind === "mac" && value.id === computer.id} onChoose={() => onChange({ kind: "mac", id: computer.id })} />
  );
  if (adding) {
    return (
      <AddComputerGuide known={lent.map((computer) => computer.id)}
        onBack={() => { setAdding(false); refresh(); }}
        onUse={(id) => { setAdding(false); refresh(); onChange({ kind: "mac", id }); }} />
    );
  }
  return (
    <Card label={t("workPlace.label")} action={lent.length > 0 && (
      <LabelAction data-panel-action="edit-computers" onClick={() => setEditing((on) => !on)}>{t(editing ? "workPlace.done" : "workPlace.edit")}</LabelAction>
    )}>
      {editing ? (
        <div className="flex flex-col divide-y divide-line-subtle">
          {lent.map((computer) => (
            <EditableComputer key={computer.id} computer={computer} onRename={(name) => rename(computer.id, name)} onRemove={() => setRemoving(computer)} />
          ))}
        </div>
      ) : <div role="radiogroup" aria-label={t("workPlace.label")} className="flex flex-col max-md:divide-y max-md:divide-line-subtle" data-work-place>
        {showServer && (
          <PlaceRow choice="server" icon={Globe} title={serverName ?? t("workPlace.server.title")} hint={t("workPlace.can.web")}
            checked={value.kind === "server"} onChoose={() => onChange({ kind: "server" })} />
        )}
        {others.filter((computer) => computer.id === ownMachine).map(lentRow)}
        {lend && <HereRow lend={lend} checked={value.kind === "mac" && value.id === lend.id} onUse={(id) => onChange({ kind: "mac", id })} />}
        {others.filter((computer) => computer.id !== ownMachine).map(lentRow)}
        {value.kind === "other" && <PlaceRow choice="other" icon={Monitor} title={workChoiceLabel(value)} checked disabled onChoose={() => {}} />}
      </div>}
      {error ? <p role="alert" className="px-3.5 py-2 text-base text-danger">{error}</p> : null}
      <ConfirmDialog open={removing !== null} title={t("workPlace.removeTitle", { name: removing?.name ?? "" })}
        body={t("workPlace.removeBody")} confirmLabel={t("workPlace.removeConfirm")} cancelLabel={t("common.cancel")}
        onCancel={() => setRemoving(null)} onConfirm={() => { if (removing) remove(removing); }} />
      <NavRow data-panel-link="add-computer" icon={Plus} drill={false} title={t(lend ? "workPlace.addOther" : "workPlace.add")} onClick={() => setAdding(true)} />
    </Card>
  );
}

/** The chooser for one bot: picking a place saves it, and the server keeps the bot's own browser on. */
export function BotWorkPlace({ bot, patch }: { bot: Pick<Bot, "computer" | "cloudBackend" | "lentComputerId">; patch: (patch: WorkPatch & { browser?: boolean }) => void }) {
  const value = workChoiceOf(bot);
  return (
    <WorkPlaceChooser value={value} onChange={(choice) => {
      if (sameChoice(value, choice)) return;
      patch(choice.kind === "server" ? { ...workPatch(choice), browser: true } : workPatch(choice));
    }} />
  );
}
