import { expect, it } from "vitest";
import { shareReads } from "./share-reads.ts";

it("gives everyone who asks during a read the same next one, never the one already running", async () => {
  const ends: Array<(value: number) => void> = [];
  const read = shareReads((_key: string) => new Promise<number>((resolve) => { ends.push(resolve); }), (key) => key);
  const first = read("a"), second = read("a"), third = read("a"), other = read("b");
  expect(ends).toHaveLength(2);
  ends[0]!(1); ends[1]!(9);
  expect([await first, await other]).toEqual([1, 9]);
  await Promise.resolve();
  expect(ends).toHaveLength(3);
  ends[2]!(2);
  expect(await Promise.all([second, third])).toEqual([2, 2]);
  const later = read("a");
  ends[3]!(3);
  expect(await later).toBe(3);
});

it("reads again after a failure", async () => {
  let tries = 0;
  const read = shareReads(async (_key: string) => { if (++tries === 1) throw new Error("busy"); return tries; }, (key) => key);
  const failed = expect(read("a")).rejects.toThrow("busy"), next = read("a");
  await failed;
  expect(await next).toBe(2);
});
