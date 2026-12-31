import { expect, it } from "vitest";
import { createLowDiskNotice } from "./low-disk-notice.ts";

const GB = 1024 ** 3, DAY = 24 * 60 * 60_000;

it("tells once when the disk runs low, again after three days, and again once it recovered and ran low", async () => {
  let free = 20 * GB, at = 0;
  const told: string[] = [];
  const { check } = createLowDiskNotice({ dir: "/", tell: (gb) => told.push(gb), freeBytes: async () => free, now: () => at });
  await check();
  expect(told).toEqual([]);
  free = 3.3 * GB; await check(); await check();
  expect(told).toEqual(["3.3"]);
  free = 6 * GB; await check(); free = 4 * GB; await check();
  expect(told, "hovering at the limit is not news").toHaveLength(1);
  at += 3 * DAY; await check();
  expect(told).toEqual(["3.3", "4.0"]);
  free = 9 * GB; await check(); free = 1 * GB; await check();
  expect(told).toEqual(["3.3", "4.0", "1.0"]);
});

it("reads the real disk, and says nothing when it cannot be read", async () => {
  const told: string[] = [];
  await createLowDiskNotice({ dir: "/nowhere/at/all", tell: (gb) => told.push(gb) }).check();
  expect(told).toEqual([]);
});
