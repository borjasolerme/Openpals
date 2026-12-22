import type { AppState, Bot, Group, SidePanelKind } from "@/state/store-types";

/** What the chat's name button says it opens. */
export const BOT_PANEL_ID = "bot-panel";

export const SIDE_PANEL_DEFAULT_WIDTH = 320;
export const SIDE_PANEL_MIN_WIDTH = 300;
/** Letting go of the edge with the panel narrower than this closes it. */
export const SIDE_PANEL_CLOSE_WIDTH = 244;
/** What a panel leaves the chat, unless that would take the panel under its own minimum. */
export const CHAT_MIN_WIDTH = 424;

const WIDTH_KEY = "openpals-side-panel-width";
const OPEN_KEY = "openpals-side-panel-open";
/** The panels that are still there after a restart. The others answer a question of the moment. */
const REMEMBERED: readonly SidePanelKind[] = ["settings", "computer"];

/** Storage can be unavailable: the panel then keeps to its defaults. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
  }
}

export function readSidePanelWidth(): number {
  const stored = Number(read(WIDTH_KEY));
  return Number.isFinite(stored) && stored >= SIDE_PANEL_MIN_WIDTH ? Math.round(stored) : SIDE_PANEL_DEFAULT_WIDTH;
}

export function writeSidePanelWidth(width: number): void {
  write(WIDTH_KEY, width === SIDE_PANEL_DEFAULT_WIDTH ? null : String(width));
}

/** A panel takes at most half of what it shares with the chat, and always leaves the chat its minimum. */
export function clampSidePanelWidth(width: number, room: number): number {
  const most = Math.min(Math.floor(room / 2), room - CHAT_MIN_WIDTH);
  return Math.round(Math.max(SIDE_PANEL_MIN_WIDTH, Math.min(most, width)));
}

export function rememberedSidePanel(): SidePanelKind | null {
  const besideChat = globalThis.matchMedia?.("(min-width: 768px)").matches ?? false;
  if (!besideChat) return null;
  const stored = read(OPEN_KEY);
  return REMEMBERED.find((kind) => kind === stored) ?? null;
}

export function rememberSidePanel(kind: SidePanelKind | null): void {
  write(OPEN_KEY, kind && REMEMBERED.includes(kind) ? kind : null);
}

/** The panel that can be drawn now: the open one, when the chat or page on screen has it. */
export function shownSidePanel({ state, bot, group, advanced, notifications }: {
  state: Pick<AppState, "sidePanel" | "activeView">;
  bot: Pick<Bot, "id"> | undefined;
  group: Pick<Group, "id"> | undefined;
  advanced: boolean;
  notifications: boolean;
}): SidePanelKind | null {
  const kind = state.sidePanel;
  if (kind === "notifications") return notifications ? kind : null;
  if (bot) return kind;
  const hasRoomPanel = group !== undefined && !advanced && state.activeView === "chat";
  return kind === "settings" && hasRoomPanel ? kind : null;
}
