import { useSyncExternalStore } from "react";
import { z } from "zod";
import { flagPreference } from "./flag-preference";

/** The sidebar as it is, or "icons": the column of avatars the person dragged its edge down to. */
export type SidebarDensity = "comfortable" | "icons";
export type SidebarToolsLayout = "rows" | "toolbar";

export const SIDEBAR_TOOLS_LAYOUTS: readonly SidebarToolsLayout[] = ["rows", "toolbar"];

export const SIDEBAR_DENSITY_KEY = "openpals.sidebarDensity";
const SIDEBAR_HIDDEN_KEY = "openpals.sidebarHidden";
export const SIDEBAR_TOOLS_LAYOUT_KEY = "openpals.sidebarToolsLayout";
export const SIDEBAR_WIDTH_KEY = "openpals.sidebarWidth";
export const SIMPLE_SIDEBAR_WIDTH_KEY = "openpals.sidebarWidth.simple";
export const SIDEBAR_COLLAPSED_SECTIONS_KEY = "openpals.sidebarCollapsedSections.v1";
export const SIDEBAR_SECTION_ORDER_KEY = "openpals.sidebarSectionOrder.v1";
export const SIMPLE_SIDEBAR_SECTION_ORDER_KEY = "openpals.sidebarSectionOrder.simple.v1";
const LOCAL_PIN_ORDER_KEY = "openpals.pinnedCircleOrder.v1";

/** What the sidebar's key keeps for the column of avatars. The values an older app kept there ("compact", "icons") open
 * the sidebar as it is. */
const AVATARS = "avatars";

export function parseSidebarDensity(value: string | null): SidebarDensity {
  return value === AVATARS ? "icons" : "comfortable";
}

export function loadSidebarDensity(storage?: Pick<Storage, "getItem"> | null): SidebarDensity {
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    return parseSidebarDensity(target?.getItem(SIDEBAR_DENSITY_KEY) ?? null);
  } catch {
    return "comfortable";
  }
}

export function saveSidebarDensity(
  density: SidebarDensity,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    target?.setItem(SIDEBAR_DENSITY_KEY, density === "icons" ? AVATARS : density);
  } catch {
  }
}

export function parseSidebarToolsLayout(value: string | null): SidebarToolsLayout {
  switch (value) {
    case "rows":
    case "toolbar":
      return value;
    default:
      return "rows";
  }
}

export function loadSidebarToolsLayout(storage?: Pick<Storage, "getItem"> | null): SidebarToolsLayout {
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    return parseSidebarToolsLayout(target?.getItem(SIDEBAR_TOOLS_LAYOUT_KEY) ?? null);
  } catch {
    return "rows";
  }
}

export function saveSidebarToolsLayout(
  layout: SidebarToolsLayout,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    target?.setItem(SIDEBAR_TOOLS_LAYOUT_KEY, layout);
  } catch {
  }
}

let densitySessionChoice: SidebarDensity | undefined;
const densityListeners = new Set<() => void>();

function currentSidebarDensity(): SidebarDensity {
  return densitySessionChoice ?? loadSidebarDensity();
}

function notifyDensity() {
  for (const listener of densityListeners) listener();
}

function onDensityStorage(event: StorageEvent) {
  if (event.key !== SIDEBAR_DENSITY_KEY && event.key !== null) return;
  try {
    if (event.storageArea && event.storageArea !== globalThis.localStorage) return;
  } catch {
    return;
  }
  densitySessionChoice = undefined;
  notifyDensity();
}

function subscribeDensity(listener: () => void): () => void {
  densityListeners.add(listener);
  if (densityListeners.size === 1 && typeof window !== "undefined") {
    window.addEventListener("storage", onDensityStorage);
  }
  return () => {
    densityListeners.delete(listener);
    if (densityListeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onDensityStorage);
    }
  };
}

export function setSidebarDensity(density: SidebarDensity): void {
  densitySessionChoice = density;
  saveSidebarDensity(density);
  notifyDensity();
}

export function useSidebarDensity(): SidebarDensity {
  return useSyncExternalStore(subscribeDensity, currentSidebarDensity, () => "comfortable");
}

let toolsLayoutSessionChoice: SidebarToolsLayout | undefined;
const toolsLayoutListeners = new Set<() => void>();

function currentSidebarToolsLayout(): SidebarToolsLayout {
  return toolsLayoutSessionChoice ?? loadSidebarToolsLayout();
}

function notifyToolsLayout() {
  for (const listener of toolsLayoutListeners) listener();
}

function onToolsLayoutStorage(event: StorageEvent) {
  if (event.key !== SIDEBAR_TOOLS_LAYOUT_KEY && event.key !== null) return;
  try {
    if (event.storageArea && event.storageArea !== globalThis.localStorage) return;
  } catch {
    return;
  }
  toolsLayoutSessionChoice = undefined;
  notifyToolsLayout();
}

export function subscribeSidebarToolsLayout(listener: () => void): () => void {
  toolsLayoutListeners.add(listener);
  if (toolsLayoutListeners.size === 1 && typeof window !== "undefined") {
    window.addEventListener("storage", onToolsLayoutStorage);
  }
  return () => {
    toolsLayoutListeners.delete(listener);
    if (toolsLayoutListeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onToolsLayoutStorage);
    }
  };
}

export function setSidebarToolsLayout(layout: SidebarToolsLayout): void {
  toolsLayoutSessionChoice = layout;
  saveSidebarToolsLayout(layout);
  notifyToolsLayout();
}

export function useSidebarToolsLayout(): SidebarToolsLayout {
  return useSyncExternalStore(subscribeSidebarToolsLayout, currentSidebarToolsLayout, () => "rows");
}

/** The narrowest the open sidebar gets. */
export const SIDEBAR_MIN_WIDTH = 240;

/** What the open sidebar leaves the chat; with less, it is its column of avatars. */
export const CHAT_MIN_WIDTH = 424;

export function clampSidebarWidth(width: number, viewportWidth: number, max = 480): number {
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(max, viewportWidth - CHAT_MIN_WIDTH, Math.round(width)));
}

export function loadSidebarWidth(storage?: Pick<Storage, "getItem"> | null, key = SIDEBAR_WIDTH_KEY): number | null {
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    const raw = target?.getItem(key);
    if (raw === null || raw === undefined || !/^\d+$/.test(raw)) return null;
    const width = Number(raw);
    return width >= SIDEBAR_MIN_WIDTH && width <= 480 ? width : null;
  } catch {
    return null;
  }
}

export function saveSidebarWidth(width: number, storage?: Pick<Storage, "setItem"> | null, key = SIDEBAR_WIDTH_KEY): void {
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    target?.setItem(key, String(width));
  } catch {
  }
}

/** Pinned bots and groups as a grid of large avatars; off, as they start, they are rows under a heading of their own. */
export const pinnedCircles = flagPreference("openpals.pinnedCircles", false);
/** Pins stay in place while the rest of the list scrolls. */
export const universalPins = flagPreference("openpals.universalPins", false);
/** The list shows only what is unread, and whatever is open. */
export const unreadOnly = flagPreference("openpals.sidebarUnreadOnly", false);

const stringListSchema = z.array(z.string().min(1).max(240));

function parseStringList(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = stringListSchema.safeParse(parsed);
    return result.success ? [...new Set(result.data)].slice(0, 100) : [];
  } catch {
    return [];
  }
}

function loadStringList(
  key: string,
  storage?: Pick<Storage, "getItem"> | null,
): string[] {
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    return parseStringList(target?.getItem(key) ?? null);
  } catch {
    return [];
  }
}

function saveStringList(
  key: string,
  values: string[],
  storage?: Pick<Storage, "setItem"> | null,
): string[] {
  const safe = [
    ...new Set(values.filter((value) => value.length > 0 && value.length <= 240)),
  ].slice(0, 100);
  try {
    const target = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    target?.setItem(key, JSON.stringify(safe));
  } catch {
  }
  return safe;
}

export function loadCollapsedSections(storage?: Pick<Storage, "getItem"> | null): string[] {
  return loadStringList(SIDEBAR_COLLAPSED_SECTIONS_KEY, storage);
}

export function saveCollapsedSections(
  ids: string[],
  storage?: Pick<Storage, "setItem"> | null,
): void {
  saveStringList(SIDEBAR_COLLAPSED_SECTIONS_KEY, ids, storage);
}

export function toggleCollapsedSection(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((candidate) => candidate !== id) : [...ids, id];
}

export function loadSectionOrder(storage?: Pick<Storage, "getItem"> | null): string[] {
  return loadStringList(SIDEBAR_SECTION_ORDER_KEY, storage);
}

export function saveSectionOrder(
  ids: string[],
  storage?: Pick<Storage, "setItem"> | null,
): void {
  saveStringList(SIDEBAR_SECTION_ORDER_KEY, ids, storage);
}

export function loadSimpleSectionOrder(storage?: Pick<Storage, "getItem"> | null): string[] {
  return loadStringList(SIMPLE_SIDEBAR_SECTION_ORDER_KEY, storage);
}

export function saveSimpleSectionOrder(
  ids: string[],
  storage?: Pick<Storage, "setItem"> | null,
): void {
  saveStringList(SIMPLE_SIDEBAR_SECTION_ORDER_KEY, ids, storage);
}

/** The order of the pins as this browser alone kept it before the server did. */
export function localPinOrder(): string[] {
  return loadStringList(LOCAL_PIN_ORDER_KEY);
}

export function forgetLocalPinOrder(): void {
  try {
    globalThis.localStorage?.removeItem(LOCAL_PIN_ORDER_KEY);
  } catch {
  }
}

const hiddenListeners = new Set<() => void>();

function loadSidebarHidden(): boolean {
  try {
    return globalThis.localStorage?.getItem(SIDEBAR_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

let hiddenChoice: boolean | undefined;

function subscribeHidden(listener: () => void): () => void {
  hiddenListeners.add(listener);
  return () => hiddenListeners.delete(listener);
}

/** ⌘B hides the whole sidebar on a wide window and brings it back; a phone keeps its drawer either way. */
export function toggleSidebarHidden(): void {
  hiddenChoice = !(hiddenChoice ?? loadSidebarHidden());
  try {
    globalThis.localStorage?.setItem(SIDEBAR_HIDDEN_KEY, hiddenChoice ? "1" : "0");
  } catch {
  }
  for (const listener of hiddenListeners) listener();
}

export function useSidebarHidden(): boolean {
  return useSyncExternalStore(subscribeHidden, () => hiddenChoice ?? loadSidebarHidden(), () => false);
}
