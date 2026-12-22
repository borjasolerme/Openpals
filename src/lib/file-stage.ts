import { useSyncExternalStore } from "react";

import { documentKind, type DocumentKind } from "./document-preview";
import type { FileSpot } from "./file-quote";
import { tableDelimiter } from "./table-data";

export interface StagedFile {
  path: string;
  name: string;
  message: { threadId: string; messageId: string };
}

/** A picture of the same message as the open one, with the small version its thumbnail shows. */
export interface StagedPicture { path: string; name: string; src: string }

/** A commented part of a file to show once the file is drawn. */
export interface StageJump { text: string; spot: FileSpot }

interface OpenStage extends StagedFile {
  pictures: readonly StagedPicture[];
  jump: StageJump | null;
  /** Takes focus back when the stage closes. */
  opener: HTMLElement | null;
  /** Opened from inside a dialog, which the stage has to cover too. */
  overDialog: boolean;
}

export type StageKind = "html" | "table" | "markdown" | "image" | "text" | "json" | "video" | "audio" | DocumentKind;

const MARKDOWN = /\.(?:md|markdown)$/i;
/** Formats Chromium draws in an <img>; HEIC and TIFF are left to download. */
const IMAGE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp)$/i;
/** Containers and codecs Chromium plays. */
const VIDEO = /\.(?:mp4|m4v|mov|webm)$/i;
const AUDIO = /\.(?:mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i;
const TEXT = /\.(?:txt|text|log|jsonl|ya?ml|toml|xml|ini|cfg|conf|css|js|jsx|mjs|cjs|ts|tsx|py|rb|go|rs|java|kt|swift|c|h|cpp|cs|php|sh|sql)$/i;

export function stageKind(file: Pick<StagedFile, "name" | "path">): StageKind | null {
  const either = (pattern: RegExp) => pattern.test(file.name) || pattern.test(file.path);
  if (either(/\.html?$/i)) return "html";
  if (either(MARKDOWN)) return "markdown";
  const kind = documentKind(file.name) ?? documentKind(file.path);
  if (kind) return kind;
  if (tableDelimiter(file.name) ?? tableDelimiter(file.path)) return "table";
  if (either(IMAGE)) return "image";
  if (either(VIDEO)) return "video";
  if (either(AUDIO)) return "audio";
  if (either(/\.json$/i)) return "json";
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

function sameMessage(a: StagedFile, b: StagedFile): boolean {
  return a.message.threadId === b.message.threadId && a.message.messageId === b.message.messageId;
}

const onePerPath = (pictures: readonly StagedPicture[]) =>
  pictures.filter((picture, index) => stageKind(picture) === "image" && pictures.findIndex(({ path }) => path === picture.path) === index);

function leave(next: OpenStage | null): void {
  if (leaveGuard) leaveGuard(() => publish(next));
  else publish(next);
}

/** Opens `file` in the file stage: the document covers its conversation, whose composer stays over it. A file the stage
 * cannot show (`stageKind` is null) is left alone. `opener` is the control that asked, which gets focus back. `pictures`
 * are the message's own, to move between. A `jump` keeps the opener of a file that is already open. */
export function openFileStage(file: StagedFile, opener: HTMLElement | null = null, { pictures = [], jump = null }: { pictures?: readonly StagedPicture[]; jump?: StageJump | null } = {}): boolean {
  if (!stageKind(file)) return false;
  const beside = open && sameMessage(open, file) && open.pictures.some(({ path }) => path === file.path) ? open.pictures : onePerPath(pictures);
  const from = jump && open ? open : { opener, overDialog: Boolean(opener?.closest("dialog, [role=dialog]")) };
  const next = { path: file.path, name: file.name, message: file.message, pictures: beside, jump, opener: from.opener, overDialog: from.overDialog };
  if (open && open.path === file.path && sameMessage(open, file)) publish(next);
  else leave(next);
  return true;
}

/** Shows another picture of the open one's message, `step` places along and around the ends. */
export function moveStagePicture(step: number): void {
  if (!open || open.pictures.length < 2) return;
  const { pictures, path } = open;
  showStagePicture(pictures[(pictures.findIndex((picture) => picture.path === path) + step + pictures.length) % pictures.length]!);
}

export function showStagePicture({ path, name }: StagedPicture): void {
  if (open && open.path !== path) leave({ ...open, path, name, jump: null });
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

/** Zoom is relative to the document fitted to the stage's width. */
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 4;
const ZOOM_STEP = 0.25;

const clampZoom = (zoom: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

/** The next multiple of a quarter above or below `zoom`. */
export function zoomStep(zoom: number, direction: 1 | -1): number {
  const steps = Math.round((zoom / ZOOM_STEP) * 100) / 100;
  return clampZoom((direction > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * ZOOM_STEP);
}

/** Trackpad pinches reach the page as wheel events with ctrlKey set (Chromium); a pinch out has a negative deltaY. */
export function pinchZoom(zoom: number, deltaY: number): number {
  return Math.round(clampZoom(zoom * 2 ** (-deltaY / 100)) * 100) / 100;
}

type StageKey = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

/** What a key pressed in the stage, outside a text field, asks for. */
export function stageKeyAction(event: StageKey): "zoomIn" | "zoomOut" | "fit" | "find" | "comment" | "close" | null {
  if (event.altKey) return null;
  if (event.metaKey || event.ctrlKey) {
    const key = event.key.toLowerCase();
    if (event.shiftKey) return key === "c" ? "comment" : null;
    return key === "f" ? "find" : null;
  }
  if (event.key === "+" || event.key === "=") return "zoomIn";
  if (event.key === "-" || event.key === "_") return "zoomOut";
  if (event.key === "0") return "fit";
  if (event.key === "Escape") return "close";
  return null;
}
