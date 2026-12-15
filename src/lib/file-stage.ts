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

export type StageKind = "html" | "table" | "markdown" | "image" | "text" | DocumentKind;

const MARKDOWN = /\.(?:md|markdown)$/i;
/** Formats Chromium draws in an <img>; HEIC and TIFF are left to download. */
const IMAGE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const TEXT = /\.(?:txt|text|log|json|ya?ml|toml|xml|ini|cfg|conf|css|js|jsx|mjs|cjs|ts|tsx|py|rb|go|rs|java|kt|swift|c|h|cpp|cs|php|sh|sql)$/i;

export function stageKind(file: Pick<StagedFile, "name" | "path">): StageKind | null {
  const either = (pattern: RegExp) => pattern.test(file.name) || pattern.test(file.path);
  if (either(/\.html?$/i)) return "html";
  if (either(MARKDOWN)) return "markdown";
  const kind = documentKind(file.name) ?? documentKind(file.path);
  if (kind) return kind;
  if (tableDelimiter(file.name) ?? tableDelimiter(file.path)) return "table";
  if (either(IMAGE)) return "image";
  return either(TEXT) ? "text" : null;
}

let open: OpenStage | null = null;
const listeners = new Set<() => void>();

function publish(next: OpenStage | null): void {
  open = next;
  for (const listener of listeners) listener();
}

/** Asked before the open file closes or another opens in its place. It calls `leave` once the person has saved or let
 * go of what they changed, or never, to stay. */
export type StageLeaveGuard = (leave: () => void) => void;

let leaveGuard: StageLeaveGuard | null = null;

/** Puts `guard` between the person and closing the open file, until the returned function takes it away. */
export function guardFileStage(guard: StageLeaveGuard): () => void {
  leaveGuard = guard;
  return () => { if (leaveGuard === guard) leaveGuard = null; };
}

function sameFile(a: StagedFile | null, b: StagedFile): boolean {
  return Boolean(a) && a!.path === b.path && a!.message.threadId === b.message.threadId && a!.message.messageId === b.message.messageId;
}

function leave(next: OpenStage | null): void {
  if (leaveGuard) leaveGuard(() => publish(next));
  else publish(next);
}

/** Opens `file` in the file stage: the document fills the window with its conversation beside it. A file the stage
 * cannot show (`stageKind` is null) is left alone. `opener` is the control that asked, which gets focus back. */
export function openFileStage(file: StagedFile, opener: HTMLElement | null = null): boolean {
  if (!stageKind(file)) return false;
  const next = { path: file.path, name: file.name, message: file.message, opener, overDialog: Boolean(opener?.closest("dialog, [role=dialog]")) };
  if (sameFile(open, file)) publish(next);
  else leave(next);
  return true;
}

/** The person closes the open file; a viewer with unsaved changes asks first. */
export function closeFileStage(): void {
  if (open) leave(null);
}

/** The window moved on (another conversation or screen) without asking; a viewer keeps any unsaved changes as a draft
 * for the next time that file opens. */
export function dropFileStage(): void {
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

/** Trackpad pinches reach the page as wheel events with ctrlKey set (Chromium); a pinch out has a negative deltaY. */
export function pinchZoom(factor: number, deltaY: number): number {
  const next = factor * 2 ** (-deltaY / 100);
  return Math.round(Math.min(Math.max(next, ZOOM_STEPS[0]!), ZOOM_STEPS.at(-1)!) * 100) / 100;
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
