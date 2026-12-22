import { useRef, type ReactNode, type RefObject } from "react";

import { t } from "@/lib/i18n";
import { Button } from "./ui/Button";
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogPanel } from "./ui/Dialog";

type ConfirmTone = "danger" | "neutral";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  /** The way out, "Cancel" unless given. */
  cancelLabel?: string;
  tone?: ConfirmTone;
  onCancel: () => void;
  onConfirm: () => void;
  /** A gentler way to the same end, offered beside the confirm button ("Archive instead"). */
  alternative?: { label: string; onClick: () => void };
  pending?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/** Cancel is focused by default so a stray Enter never confirms. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={props.open} onClose={props.onCancel} initialFocusRef={cancelRef} returnFocusRef={props.returnFocusRef} busy={props.pending}>
      {(panelRef, close) => <ConfirmDialogCard ref={panelRef} cancelRef={cancelRef} {...props} onCancel={close} />}
    </Dialog>
  );
}

export function ConfirmDialogCard({
  ref,
  cancelRef,
  title,
  body,
  confirmLabel,
  cancelLabel = t("common.cancel"),
  tone = "danger",
  onCancel,
  onConfirm,
  alternative,
  pending = false,
}: ConfirmDialogProps & {
  ref?: React.Ref<HTMLDivElement>;
  cancelRef?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <DialogPanel
      ref={ref}
      role="alertdialog"
      aria-busy={pending}
      aria-describedby="confirm-dialog-body"
    >
      <DialogHeader title={title} />
      <DialogBody id="confirm-dialog-body" className="text-base text-pretty text-ink-secondary">{body}</DialogBody>
      <DialogFooter>
        <Button ref={cancelRef} onClick={onCancel} disabled={pending}>
          {cancelLabel}
        </Button>
        {alternative && <Button variant="primary" data-confirm-alternative onClick={alternative.onClick} disabled={pending}>{alternative.label}</Button>}
        <Button variant={tone === "danger" ? "destructive" : "primary"} onClick={onConfirm} pending={pending}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </DialogPanel>
  );
}
