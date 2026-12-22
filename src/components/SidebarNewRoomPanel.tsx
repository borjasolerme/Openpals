import { useRef, useState } from "react";
import { useStore } from "@/state/store";
import { t } from "@/lib/i18n";
import { imeComposing } from "@/lib/send-key";
import { BotPickerList } from "./BotPickerList";
import { Button } from "./ui/Button";
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogPanel } from "./ui/Dialog";
import { Input } from "./ui/Input";

/** Sidebar → New channel: name it and pick its bots. */
export function NewRoomPanel({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const bots = state.bots.filter((b) => !b.hidden);
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const nameRef = useRef<HTMLInputElement>(null);
  const create = () => {
    if (!picked.size) return;
    dispatch({
      type: "createGroup",
      memberIds: [...picked],
      name: name.trim() || undefined,
    });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} initialFocusRef={nameRef}>
      {(panelRef, close) => <DialogPanel ref={panelRef} size="sm">
        <DialogHeader title={t("sidebar.newChannel.title")} onClose={close} />
        <DialogBody>
        <Input
          ref={nameRef}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (imeComposing(e.nativeEvent)) { e.stopPropagation(); return; }
            if (e.key === "Enter") create();
          }}
          aria-label={t("sidebar.newChannel.nameLabel")}
          placeholder={t("sidebar.newChannel.name")}
          className="mb-3"
        />
        <BotPickerList
          bots={bots}
          picked={picked}
          onToggle={toggle}
          emptyHint={t("sidebar.newChannel.emptyHint")}
        />
        </DialogBody>
        <DialogFooter>
        <Button
          variant="primary"
          onClick={create}
          disabled={!picked.size}
          className="w-full"
        >
          {picked.size === 0
            ? t("sidebar.newChannel.create")
            : picked.size === 1
              ? t("sidebar.newChannel.createOne")
              : t("sidebar.newChannel.createMany", { count: picked.size })}
        </Button>
        </DialogFooter>
      </DialogPanel>}
    </Dialog>
  );
}
