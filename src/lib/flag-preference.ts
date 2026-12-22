import { useSyncExternalStore } from "react";

export interface FlagPreference {
  get(): boolean;
  set(enabled: boolean): void;
  use(): boolean;
}

/** An on/off choice this browser keeps under `key`. Anything but an exact "true" or "false" counts as no choice; a
 * choice made while storage is blocked holds until the page closes. */
export function flagPreference(key: string, fallback: boolean): FlagPreference {
  let chosen: boolean | undefined;
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return;
    chosen = undefined;
    notify();
  };
  const stored = (): string | null => {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const get = () => {
    if (chosen !== undefined) return chosen;
    const value = stored();
    return value === "true" || (value !== "false" && fallback);
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) globalThis.window?.addEventListener?.("storage", onStorage);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) globalThis.window?.removeEventListener?.("storage", onStorage);
    };
  };
  return {
    get,
    set(enabled) {
      chosen = enabled;
      try {
        globalThis.localStorage?.setItem(key, String(enabled));
      } catch {
      }
      notify();
    },
    use: () => useSyncExternalStore(subscribe, get, () => fallback),
  };
}
