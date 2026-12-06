import { currentStorageKey } from "../../electron/former-names.mjs";

/** Moves what the page saved under a former key to the key it reads now. A value already under the current key wins. */
export function adoptFormerStorage(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => key !== null);
  for (const key of keys) {
    const current = currentStorageKey(key);
    if (current === key) continue;
    const value = storage.getItem(key);
    if (value !== null && storage.getItem(current) === null) storage.setItem(current, value);
    storage.removeItem(key);
  }
}

for (const storage of ["localStorage", "sessionStorage"] as const) {
  try {
    adoptFormerStorage(window[storage]);
  } catch {
  }
}
