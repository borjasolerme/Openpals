import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { EMPTY_HISTORY, stepHistory, visited } from "@/lib/chat-history";
import { useModifierHeld } from "@/hooks/use-modifier-held";
import { stepKey } from "@/lib/sidebar-bot-drop";
import { shownBotIds, shownItems } from "@/lib/sidebar-shortcut-order";
import { newRoomRequest } from "@/lib/window-request";

/** A dialog on top has the keyboard. */
const dialogOpen = () => document.querySelector('[role="dialog"][aria-modal="true"]') !== null;

const isTile = (item: HTMLElement) => item.dataset.sidebarPinnedCircle !== undefined;

/** The row or tile an arrow, Home or End moves the focus to; tiles go by their grid. */
function itemTowards(items: readonly HTMLElement[], current: HTMLElement, key: string, rtl: boolean): HTMLElement | undefined {
  const index = items.indexOf(current);
  if (index < 0) return undefined;
  if (key === "Home") return items[0];
  if (key === "End") return items.at(-1);
  const tiles = items.filter(isTile);
  if (isTile(current) && (key === "ArrowLeft" || key === "ArrowRight")) return tiles[index + ((key === "ArrowRight") === rtl ? -1 : 1)];
  const step = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  if (!step) return undefined;
  if (!isTile(current)) return items[index + step];
  const top = tiles[0]!.getBoundingClientRect().top;
  const columns = tiles.filter((tile) => tile.getBoundingClientRect().top === top).length;
  return tiles[index + step * columns] ?? (step > 0 ? items[tiles.length] : undefined);
}

/** The list's own keys: arrows move the focus, Alt+arrows move the bot. */
export function sidebarListKeys(rootRef: RefObject<HTMLElement | null>, step: (id: string, direction: -1 | 1) => void) {
  return (event: ReactKeyboardEvent) => {
    if (event.defaultPrevented || !(event.target instanceof HTMLElement) || event.target.dataset.sidebarItem === undefined) return;
    const rtl = document.documentElement.dir === "rtl";
    const move = stepKey(event, isTile(event.target) ? { rtl } : undefined);
    if (move) {
      event.preventDefault();
      step(event.target.dataset.sidebarItem, move);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = itemTowards(shownItems(rootRef.current), event.target, event.key, rtl);
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
}

/** Ctrl+Tab goes through the list in the order shown while Ctrl is down, and letting Ctrl go opens the chat it stopped
 * at; Esc or leaving the window opens none. The chat it is at now, or null. */
export function useChatCycle(rootRef: RefObject<HTMLElement | null>, selectedId: string | null, open: (id: string) => void): string | null {
  const [at, setAt] = useState<string | null>(null);
  const cycle = useRef<{ ids: string[]; index: number } | null>(null);
  const latest = useRef({ selectedId, open });
  latest.current = { selectedId, open };
  useEffect(() => {
    const end = () => {
      cycle.current = null;
      setAt(null);
    };
    const down = (event: KeyboardEvent) => {
      if (event.key === "Escape" && cycle.current) {
        event.preventDefault();
        event.stopPropagation();
        end();
        return;
      }
      if (event.key !== "Tab" || !event.ctrlKey || event.metaKey || event.altKey || dialogOpen()) return;
      const ids = cycle.current?.ids ?? shownItems(rootRef.current).map((item) => item.dataset.sidebarItem!);
      if (!ids.length) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? -1 : 1;
      const from = cycle.current?.index ?? ids.indexOf(latest.current.selectedId ?? "");
      const index = from < 0 ? (step > 0 ? 0 : ids.length - 1) : (from + step + ids.length) % ids.length;
      cycle.current = { ids, index };
      setAt(ids[index]!);
    };
    const up = (event: KeyboardEvent) => {
      if (event.key !== "Control" || !cycle.current) return;
      const { ids, index } = cycle.current;
      end();
      if (ids[index] !== latest.current.selectedId) latest.current.open(ids[index]!);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", end);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", end);
    };
  }, []);
  return at;
}

const BACK_BUTTON = 3;
const FORWARD_BUTTON = 4;

/** ⌘[ and ⌘] (Ctrl elsewhere), and a mouse's side buttons, go back and forward through the chats visited. */
export function useChatHistory(selectedId: string | null, exists: (id: string) => boolean, open: (id: string) => void): void {
  const history = useRef(EMPTY_HISTORY);
  const latest = useRef({ exists, open });
  latest.current = { exists, open };
  useEffect(() => { if (selectedId) history.current = visited(history.current, selectedId); }, [selectedId]);
  useEffect(() => {
    const go = (event: Event, step: -1 | 1) => {
      event.preventDefault();
      const next = stepHistory(history.current, step, latest.current.exists);
      if (next === history.current) return;
      history.current = next;
      latest.current.open(next.ids[next.at]!);
    };
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || dialogOpen()) return;
      if (event.key === "[") go(event, -1);
      else if (event.key === "]") go(event, 1);
    };
    const mouse = (event: MouseEvent) => {
      if (event.button === BACK_BUTTON) go(event, -1);
      else if (event.button === FORWARD_BUTTON) go(event, 1);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mouseup", mouse);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mouseup", mouse);
    };
  }, []);
}

const NUMBERED = 9;

/** While ⌘ is held, the number that opens each bot. */
export function useShortcutNumbers(rootRef: RefObject<HTMLElement | null>): ReadonlyMap<string, number> | null {
  const held = useModifierHeld();
  const [numbers, setNumbers] = useState<ReadonlyMap<string, number> | null>(null);
  useEffect(() => {
    setNumbers(held ? new Map(shownBotIds(rootRef.current).slice(0, NUMBERED).map((id, index) => [id, index + 1])) : null);
  }, [held]);
  return numbers;
}

/** ⌘⇧N (Ctrl+Shift+N elsewhere). */
export function useNewRoomKey(open: () => void): void {
  newRoomRequest.useOn(open);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.key.toLowerCase() !== "n" || !event.shiftKey || event.altKey || !(event.metaKey || event.ctrlKey) || dialogOpen()) return;
      event.preventDefault();
      newRoomRequest.send();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
}
