import { useSyncExternalStore } from "react";

import { documentKind, type DocumentKind } from "./document-preview";
import { tableDelimiter } from "./table-data";

export interface StagedFile {
  path: string;
  name: string;
  message: { threadId: string; messageId: string };
}

interface OpenStage extends StagedFile {
  /** Takes focus back when the stage closes. */
  opener: HTMLElement | null;
  /** Opened from inside a dialog, which the stage has to cover rather than sit beside. */
  overDialog: boolean;
}

export type StageKind = "html" | "table" | DocumentKind;

export function stageKind(file: Pick<StagedFile, "name" | "path">): StageKind | null {
  if (/\.html?$/i.test(file.name) || /\.html?$/i.test(file.path)) return "html";
  const kind = documentKind(file.name) ?? documentKind(file.path);
  if (kind) return kind;
  return tableDelimiter(file.name) ?? tableDelimiter(file.path) ? "table" : null;
}

let open: OpenStage | null = null;
const listeners = new Set<() => void>();

function publish(next: OpenStage | null): void {
  open = next;
  for (const listener of listeners) listener();
}

/** Opens `file` in the file stage: the document fills the window with its conversation beside it. A file the stage
 * cannot show (`stageKind` is null) is left alone. `opener` is the control that asked, which gets focus back. */
export function openFileStage(file: StagedFile, opener: HTMLElement | null = null): boolean {
  if (!stageKind(file)) return false;
  publish({ path: file.path, name: file.name, message: file.message, opener, overDialog: Boolean(opener?.closest("dialog, [role=dialog]")) });
  return true;
}

export function closeFileStage(): void {
  if (open) publish(null);
}

export function useOpenStage(): OpenStage | null {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => open, () => null);
}

/** The window is wide enough for the stage and its conversation side by side; under it the stage covers the window. */
export const STAGE_BESIDE_CHAT = "(min-width: 900px)";

/** 1 is the document's own size; "fit" fills the stage's width. */
export type StageZoom = number | "fit";

export const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export function zoomStep(factor: number, direction: 1 | -1): number {
  const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse();
  return steps.find((step) => direction > 0 ? step > factor + 0.01 : step < factor - 0.01) ?? steps.at(-1)!;
}

type StageKey = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">;

/** What a key pressed in the stage, outside a text field, asks for. */
export function stageKeyAction(event: StageKey): "zoomIn" | "zoomOut" | "fit" | "find" | "close" | null {
  if (event.altKey) return null;
  if (event.metaKey || event.ctrlKey) return event.key.toLowerCase() === "f" ? "find" : null;
  if (event.key === "+" || event.key === "=") return "zoomIn";
  if (event.key === "-" || event.key === "_") return "zoomOut";
  if (event.key === "0") return "fit";
  if (event.key === "Escape") return "close";
  return null;
}
