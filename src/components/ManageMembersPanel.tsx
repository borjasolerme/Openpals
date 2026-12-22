import { useMemo, useRef, useState, type RefObject } from "react";
import { useStore } from "@/state/store";
import type { Group } from "@/state/store-types";
import { BotPickerList } from "./BotPickerList";
import { Button } from "./ui/Button";
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogPanel } from "./ui/Dialog";
import { t } from "@/lib/i18n";
import { nextMemberIds } from "@/lib/room-members";

export function ManageMembersPanel({
  group,
  onClose,
  triggerRef,
}: {
  group: Group;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const { state, dispatch } = useStore();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(group.memberIds));
  const [saveError, setSaveError] = useState<string | null>(null);
  const openedMemberIds = useRef([...group.memberIds]);

  // Archived bots stay listed while still members, or a room could keep a member you cannot remove.
  const bots = useMemo(
    () => state.bots.filter((b) => !b.hidden || group.memberIds.includes(b.id)),
    [state.bots, group.memberIds],
  );

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const memberIds = nextMemberIds(
    group.memberIds,
    picked,
    bots.map((b) => b.id),
  );
  const changed = memberIds.length !== group.memberIds.length || memberIds.some((id, i) => id !== group.memberIds[i]);

  const save = (close: () => void) => {
    if (!memberIds.length) return;
    const opened = openedMemberIds.current;
    const rosterChanged =
      opened.length !== group.memberIds.length || opened.some((id, index) => id !== group.memberIds[index]);
    if (rosterChanged) {
      setSaveError(t("room.members.changed"));
      return;
    }
    if (changed) {
      dispatch({ type: "patchGroup", groupId: group.id, patch: { memberIds } });
    }
    close();
  };

  return (
    <Dialog open onClose={onClose} returnFocusRef={triggerRef}>
      {(panelRef, close) => <DialogPanel ref={panelRef} size="sm" aria-label={`${t("room.members.manage")}: ${group.name}`}>
        <DialogHeader title={t("room.members.manage")} description={group.name} onClose={close} />
        <DialogBody>
        <BotPickerList bots={bots} picked={picked} onToggle={toggle} emptyHint={t("room.members.noBots")} />
        {!memberIds.length && <div className="mt-2 text-sm text-ink-secondary">{t("room.members.needOne")}</div>}
        {saveError && (
          <div role="alert" className="mt-2 text-sm text-danger">
            {saveError}
          </div>
        )}
        </DialogBody>
        <DialogFooter>
          <Button onClick={close}>{t("common.cancel")}</Button>
          <Button variant="primary" onClick={() => save(close)} disabled={!memberIds.length}>
            {t("common.save")}{memberIds.length ? ` · ${memberIds.length}` : ""}
          </Button>
        </DialogFooter>
      </DialogPanel>}
    </Dialog>
  );
}
