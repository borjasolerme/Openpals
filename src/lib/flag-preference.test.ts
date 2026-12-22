import { afterEach, describe, expect, it, vi } from "vitest";
import { flagPreference } from "./flag-preference";

const store = (value: string | null, setItem = vi.fn()) => vi.stubGlobal("localStorage", { getItem: () => value, setItem });

describe("flagPreference", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("follows an exact stored choice and falls back on anything else", () => {
    for (const fallback of [true, false]) {
      const flag = flagPreference("k", fallback);
      store("true");
      expect(flag.get()).toBe(true);
      store("false");
      expect(flag.get()).toBe(false);
      for (const value of [null, "", "yes", "1"]) {
        store(value);
        expect(flag.get(), String(value)).toBe(fallback);
      }
    }
  });

  it("stores the choice, and keeps it for the session when storage is blocked", () => {
    const setItem = vi.fn();
    store(null, setItem);
    flagPreference("k", false).set(true);
    expect(setItem).toHaveBeenCalledWith("k", "true");

    const blocked = () => { throw new Error("blocked"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    const flag = flagPreference("k", true);
    expect(flag.get()).toBe(true);
    flag.set(false);
    expect(flag.get()).toBe(false);
  });
});
