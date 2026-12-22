import { useEffect, type Dispatch } from "react";
import { pinChanges, pinnedInOrder } from "../../shared/pins";
import { forgetLocalPinOrder, localPinOrder } from "@/lib/sidebar-preferences";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { api } from "@/state/store";
import { useStoreRef } from "@/state/store-ref";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import type { Action, AppState, Bot } from "@/state/store-types";

const failure = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** Whether this person may move bots to another place in the list, from a menu or by dragging. */
export function useMayMoveBots(): boolean {
  return useOwnerOrAdmin() !== false;
}

/** Shows `botIds` in this order at once and saves it; every other bot keeps its place in the fleet. */
export function saveBotOrder(dispatch: Dispatch<Action>, bots: readonly Pick<Bot, "id">[], botIds: string[]): void {
  const before = bots.filter((bot) => botIds.includes(bot.id)).map((bot) => bot.id);
  if (before.length === botIds.length && before.every((id, index) => id === botIds[index])) return;
  dispatch({ type: "botsOrdered", botIds });
  void api("/api/bots/order", { method: "PUT", body: JSON.stringify({ botIds }) }).catch((cause) => {
    dispatch({ type: "botsOrdered", botIds: before });
    dispatch({ type: "error", message: failure(cause) });
  });
}

/** Pins `pinned` in this order and unpins `unpinned`, at once and then on the server. Whether the server took it. */
export async function savePins(
  dispatch: Dispatch<Action>,
  state: Pick<AppState, "bots" | "groups">,
  { pinned, unpinned = [] }: { pinned: string[]; unpinned?: string[] },
): Promise<boolean> {
  const items = [...state.bots, ...state.groups];
  if (!pinChanges(items, pinned, unpinned).size) return true;
  const before = pinnedInOrder(items).map((item) => item.id);
  dispatch({ type: "pinsArranged", pinned, unpinned });
  try {
    await api("/api/pins", { method: "PUT", body: JSON.stringify({ pinned, unpinned }) });
    return true;
  } catch (cause) {
    dispatch({ type: "pinsArranged", pinned: before, unpinned: pinned.filter((id) => !before.includes(id)) });
    dispatch({ type: "error", message: failure(cause) });
    return false;
  }
}

/** Pins a bot or room after the others, or unpins it. */
export function togglePin(dispatch: Dispatch<Action>, state: Pick<AppState, "bots" | "groups">, item: { id: string; pinned?: boolean }): void {
  void savePins(dispatch, state, item.pinned ? { pinned: [], unpinned: [item.id] } : { pinned: [item.id] });
}

/** Hands the server, once, the order of the pins that only this browser kept. */
export function useLocalPinOrderHandover(): void {
  const mayMove = useMayMoveBots();
  const hydrated = useStoreSelector((s) => s.hydrated === true);
  const dispatch = useStoreDispatch();
  const store = useStoreRef();
  useEffect(() => {
    const local = hydrated && mayMove ? localPinOrder() : [];
    if (!local.length) return;
    const state = store.state();
    const pins = pinnedInOrder([...state.bots, ...state.groups]);
    if (pins.some((pin) => pin.pinRank !== undefined)) return forgetLocalPinOrder();
    void savePins(dispatch, state, { pinned: local.filter((id) => pins.some((pin) => pin.id === id)) })
      .then((saved) => { if (saved) forgetLocalPinOrder(); });
  }, [hydrated, mayMove, dispatch, store]);
}
