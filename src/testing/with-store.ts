import { createElement, type ReactNode } from "react";

import { initialState } from "@/state/store";
import { StoreContext, type StoreValue } from "@/state/store-context";
import type { AppState } from "@/state/store-types";

/** The children over a still store: `state` over the empty app's, and a dispatch that does nothing. */
export function withStore(state: Partial<AppState>, children: ReactNode) {
  const store = { state: { ...initialState, ...state }, dispatch: () => {} } as unknown as StoreValue;
  return createElement(StoreContext.Provider, { value: store }, children);
}
