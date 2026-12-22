import { useState, type ReactNode } from "react";
import { Check, Globe, Monitor, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useThisComputerName } from "@/lib/place";
import {
  forgetWorkComputer, renameWorkComputer, sameChoice, serverMachine, useWorkComputers, workChoiceLabel, workChoiceOf, workComputerNote,
  workComputerState, workPatch, type WorkChoice, type WorkComputer, type WorkPatch,
} from "@/lib/work-computers";
import type { Bot } from "@/state/store-types";
import { Card, LabelAction, LinkRow, TrashButton, rowCls, titleCls } from "../bot-panel/rows";
import { ConfirmDialog } from "../ConfirmDialog";
import { Input } from "../ui/Input";
import { AddComputerGuide } from "./AddComputerGuide";

/**
 * Where a bot works, as one list: the server by its own name, then each computer lent to it by its own name, and Add.
 * A row is the name and one thing: an icon for what it does, a word when it can't be used, or the fix when something is
 * missing. A lent computer that is the server's own machine shows once. A place set elsewhere (this computer, a bot's
 * own cloud computer, none) shows checked so the list stays true, but is not offered.
 */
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

function PlaceRow({ choice, title, checked, onChoose, aside, disabled, help }: {
  choice: string; title: string; checked: boolean; onChoose: () => void; aside?: ReactNode; disabled?: boolean; help?: ReactNode;
}) {
  return (
    <div>
      <div className={cn(rowCls, "py-0 md:py-0")}>
        <button type="button" role="radio" data-panel-choice={choice} aria-checked={checked} disabled={disabled} onClick={onChoose}
          className={cn("flex min-h-11.5 min-w-0 flex-1 items-center text-left disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8", titleCls)}>
          <span className="truncate">{title}</span>
        </button>
        {aside}
        <span className="flex w-4 shrink-0 text-ink">{checked && <Check size={16} aria-hidden="true" />}</span>
      </div>
      {help && <p role="status" className="px-3.5 pb-2.5 text-base leading-snug text-ink-secondary" data-work-place-help>{help}</p>}
    </div>
  );
}

const capability = (Icon: typeof Monitor, label: string) => (
  <span className="flex shrink-0 text-ink-secondary" title={label} aria-label={label} role="img"><Icon size={16} aria-hidden="true" /></span>
);

function ComputerAside({ computer, open, onToggle }: { computer: WorkComputer; open: boolean; onToggle: () => void }) {
  const note = workComputerNote(computer);
  if (note.kind === "screen") return capability(Monitor, t("workPlace.can.screen"));
  if (note.kind === "state") return <span className="shrink-0 text-base text-ink-secondary">{t(`workComputer.mac.state.${note.state}`)}</span>;
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} data-work-place-fix={note.fix}
      className="shrink-0 text-base font-medium text-accent-text hover:underline">
      {t(note.fix === "chrome" ? "workPlace.fix.chrome" : "workPlace.fix.screen")}
    </button>
  );
}

export function WorkPlaceChooser({ value, onChange }: { value: WorkChoice; onChange: (choice: WorkChoice) => void }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<WorkComputer | null>(null);
  const [helping, setHelping] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { computers, refresh } = useWorkComputers(true);
  const serverName = useThisComputerName(true);
  const lent = (computers ?? []).filter((computer) => computer.lent || (value.kind === "mac" && value.id === computer.id));
  const ownMachine = serverMachine(serverName, lent);
  const showServer = !ownMachine || value.kind === "server";
  const failed = (cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause));
  const rename = (id: string, name: string) => { setError(""); void renameWorkComputer(id, name).then(refresh, failed); };
  const remove = (computer: WorkComputer) => { setRemoving(null); setError(""); void forgetWorkComputer(computer.id).then(refresh, failed); };
  const helpFor = (computer: WorkComputer) => {
    const note = workComputerNote(computer);
    if (helping !== computer.id || note.kind !== "fix") return undefined;
    return t(note.fix === "chrome" ? "workPlace.fix.chromeHow" : "workPlace.fix.screenHow", { name: computer.name });
  };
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
      ) : <div role="radiogroup" aria-label={t("workPlace.label")} className="flex flex-col divide-y divide-line-subtle" data-work-place>
        {showServer && (
          <PlaceRow choice="server" title={serverName ?? t("workPlace.server.title")} checked={value.kind === "server"}
            onChoose={() => onChange({ kind: "server" })} aside={capability(Globe, t("workPlace.can.web"))} />
        )}
        {lent.map((computer) => (
          <PlaceRow key={computer.id} choice={computer.id} title={computer.name} checked={value.kind === "mac" && value.id === computer.id}
            onChoose={() => onChange({ kind: "mac", id: computer.id })} help={helpFor(computer)}
            aside={<ComputerAside computer={computer} open={helping === computer.id}
              onToggle={() => setHelping((id) => (id === computer.id ? null : computer.id))} />} />
        ))}
        {value.kind === "other" && <PlaceRow choice="other" title={workChoiceLabel(value)} checked disabled onChoose={() => {}} />}
      </div>}
      {error ? <p role="alert" className="px-3.5 py-2 text-base text-danger">{error}</p> : null}
      <ConfirmDialog open={removing !== null} title={t("workPlace.removeTitle", { name: removing?.name ?? "" })}
        body={t("workPlace.removeBody")} confirmLabel={t("workPlace.removeConfirm")} cancelLabel={t("common.cancel")}
        onCancel={() => setRemoving(null)} onConfirm={() => { if (removing) remove(removing); }} />
      <LinkRow data-panel-link="add-computer" icon={Plus} onClick={() => setAdding(true)}>{t("workPlace.add")}</LinkRow>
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
