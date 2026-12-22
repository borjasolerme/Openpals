import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { dataTransferFiles, dataTransferHasFiles } from "@/lib/composer-attachments";
import { t } from "@/lib/i18n";

/** The part of the page whose dropped files go to the composer inside it. */
function dropPaneOf(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  return node.closest<HTMLElement>("[data-drop-pane]") ?? node.closest<HTMLElement>("main");
}

/** Takes the files dropped on the composer's pane, which must be positioned: the cover shown over it fills it. */
export function ComposerFileDrop({ within, onFiles, onUnreadable, onDraggingChange }: {
  within: RefObject<HTMLElement | null>;
  onFiles: (files: File[]) => void;
  onUnreadable: () => void;
  onDraggingChange: (dragging: boolean) => void;
}) {
  const [cover, setCover] = useState<HTMLElement | null>(null);
  const callbacks = useRef({ onFiles, onUnreadable, onDraggingChange });
  callbacks.current = { onFiles, onUnreadable, onDraggingChange };

  useEffect(() => {
    // dragenter and dragleave fire once per element crossed.
    let depth = 0;
    const show = (pane: HTMLElement | null) => {
      setCover(pane);
      callbacks.current.onDraggingChange(pane !== null);
    };
    const ownPane = (event: DragEvent) => {
      const pane = dropPaneOf(within.current);
      return pane === dropPaneOf(event.target) ? pane ?? document.body : null;
    };
    const onEnter = (event: DragEvent) => {
      const pane = ownPane(event);
      if (!pane || !dataTransferHasFiles(event.dataTransfer)) return;
      depth += 1;
      show(pane);
    };
    const onLeave = (event: DragEvent) => {
      if (!ownPane(event) || depth === 0) return;
      depth -= 1;
      if (depth === 0) show(null);
    };
    // Without preventDefault the browser opens a dropped file in place of the app.
    const onOver = (event: DragEvent) => {
      if (event.defaultPrevented || !dataTransferHasFiles(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer && !ownPane(event)) event.dataTransfer.dropEffect = "none";
    };
    const onDrop = (event: DragEvent) => {
      const dragging = depth > 0;
      depth = 0;
      if (dragging) show(null);
      if (event.defaultPrevented) return;
      const hasFiles = dataTransferHasFiles(event.dataTransfer);
      if (!hasFiles && !dragging) return;
      const mine = ownPane(event);
      if (!mine) return;
      event.preventDefault();
      const files = dataTransferFiles(event.dataTransfer);
      if (files.length) callbacks.current.onFiles(files);
      else callbacks.current.onUnreadable();
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [within]);

  return cover && createPortal(
    <div
      aria-hidden="true"
      data-composer-drop
      className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-[inherit] bg-fill-strong transition-opacity duration-fast ease-out starting:opacity-0"
    >
      <span className="rounded-full bg-ink px-3 py-1.5 text-lg leading-5 text-app">{t("composer.dropHere")}</span>
    </div>,
    cover,
  );
}
