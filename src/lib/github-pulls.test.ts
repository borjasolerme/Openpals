import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PullStatus } from "../../shared/github-pulls";
import { ApiError } from "@/state/api";
import { createPullStore } from "./github-pulls";

const status = (state: PullStatus["state"]): PullStatus => ({ state, title: "T", additions: 1, deletions: 0 });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("asks once for links that appear together, and tells its listeners", async () => {
  const ask = vi.fn(async () => ({ "a/b/1": status("open") }));
  const store = createPullStore(ask);
  const heard = vi.fn();
  store.subscribe(heard);
  store.show("a/b/1"); store.show("a/b/1"); store.show("a/b/2");
  await vi.runAllTimersAsync();
  expect(ask).toHaveBeenCalledExactlyOnceWith(["a/b/1", "a/b/2"]);
  expect(store.get("a/b/1")?.state).toBe("open");
  expect(store.get("a/b/2")).toBeUndefined();
  expect(heard).toHaveBeenCalledOnce();
});

it("asks again for shown ones a minute later, but not for a merged or gone one", async () => {
  const ask = vi.fn(async (keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, status(key.endsWith("/2") ? "merged" : "open")])));
  const store = createPullStore(ask);
  store.show("a/b/1"); store.show("a/b/2");
  const hide = store.show("a/b/3");
  await vi.runAllTimersAsync();
  hide();
  store.refreshShown();
  await vi.runAllTimersAsync();
  expect(ask).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(61_000);
  store.refreshShown();
  await vi.runAllTimersAsync();
  expect(ask.mock.calls[1]).toEqual([["a/b/1"]]);
});

it("stops asking once the server refuses", async () => {
  const ask = vi.fn(async () => { throw new ApiError("no", 403); });
  const store = createPullStore(ask);
  store.show("a/b/1");
  await vi.runAllTimersAsync();
  store.show("a/b/2");
  await vi.runAllTimersAsync();
  expect(ask).toHaveBeenCalledOnce();
});
