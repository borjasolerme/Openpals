import { pinChanges, pinnedInOrder } from "../shared/pins.ts";
import type { Store } from "./store.ts";

export type PinStore = Pick<Store, "bots" | "groups" | "bot" | "group" | "patchBot" | "patchGroup">;

/** The place after everything pinned now. */
export function nextPinRank(store: Pick<PinStore, "bots" | "groups">): number {
  return pinnedInOrder([...store.bots, ...store.groups]).reduce((next, item) => Math.max(next, (item.pinRank ?? -1) + 1), 0);
}

/** Pins and unpins as `pinChanges` says, and answers everything pinned after it, in order. */
export function arrangePins(store: PinStore, pinned: readonly string[], unpinned: readonly string[]): string[] {
  for (const [id, change] of pinChanges([...store.bots, ...store.groups], pinned, unpinned)) {
    if (store.bot(id)) store.patchBot(id, change);
    else store.patchGroup(id, change);
  }
  return pinnedInOrder([...store.bots, ...store.groups]).map((item) => item.id);
}
