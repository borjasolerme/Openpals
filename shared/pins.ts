import { reorderStable } from "./bot-order.ts";

export type Pinnable = { id: string; pinned?: boolean; pinRank?: number };
export type PinChange = Required<Pick<Pinnable, "pinned">> & Pick<Pinnable, "pinRank">;

/** Everything pinned, bots and rooms alike, in the order it is shown; a pin without a rank follows those with one. */
export function pinnedInOrder<T extends Pinnable>(items: readonly T[]): T[] {
  return items.filter((item) => item.pinned).sort((a, b) => (a.pinRank ?? Infinity) - (b.pinRank ?? Infinity) || 0);
}

/** What pinning `pinned` in that order and unpinning `unpinned` changes, by id. Anything else that is pinned stays pinned
 * where it stands, so two people arranging pins at once lose neither's. */
export function pinChanges(items: readonly Pinnable[], pinned: readonly string[], unpinned: readonly string[]): Map<string, PinChange> {
  const changes = new Map<string, PinChange>();
  for (const item of items) if (item.pinned && unpinned.includes(item.id)) changes.set(item.id, { pinned: false });
  const before = pinnedInOrder(items).filter((item) => !unpinned.includes(item.id));
  const added = pinned.flatMap((id) => items.find((item) => item.id === id && !before.includes(item)) ?? []);
  reorderStable([...before, ...added], pinned).forEach((item, pinRank) => {
    if (!item.pinned || item.pinRank !== pinRank) changes.set(item.id, { pinned: true, pinRank });
  });
  return changes;
}
