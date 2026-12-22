import { placeAt } from "./sidebar-drag";

/** Where a dragged bot lands against the row under the pointer: above it or below it. */
export type BotDropPlace = "before" | "after";
export type BotDrop = { botId: string; place: BotDropPlace };

export function botDropPlace(offset: number, height: number): BotDropPlace {
  const fraction = height > 0 ? offset / height : 0.5;
  return fraction < 0.5 ? "before" : "after";
}

function placed(ids: readonly string[], botId: string, index: number): string[] | null {
  const order = placeAt(ids, botId, index);
  return order.every((id, position) => id === ids[position]) ? null : order;
}

/** The list's order once `botId` is dropped there, or null when the drop changes nothing. */
export function planBotDrop(ids: readonly string[], botId: string, drop: BotDrop): string[] | null {
  if (!ids.includes(botId) || drop.botId === botId || !ids.includes(drop.botId)) return null;
  const others = ids.filter((id) => id !== botId);
  return placed(ids, botId, others.indexOf(drop.botId) + (drop.place === "after" ? 1 : 0));
}

export function stepBot(ids: readonly string[], botId: string, direction: -1 | 1): string[] | null {
  const index = ids.indexOf(botId);
  if (index < 0 || index + direction < 0 || index + direction >= ids.length) return null;
  return placed(ids, botId, index + direction);
}

type StepKeyEvent = { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };

/** Alt+Up/Down moves a bot one place; `sideways`, in a grid, Alt+Left/Right does too, following the reading direction. */
export function stepKey(event: StepKeyEvent, sideways?: { rtl: boolean }): -1 | 1 | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  if (event.key === "ArrowUp") return -1;
  if (event.key === "ArrowDown") return 1;
  if (!sideways || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return null;
  return (event.key === "ArrowLeft") === sideways.rtl ? 1 : -1;
}
