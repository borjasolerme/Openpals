import { expect, it, vi } from "vitest";
import { createPullReader, pullQuery } from "./github-pulls.ts";

const pull = (state: string, more: object = {}) => ({ pullRequest: { title: "Faster start", state, isDraft: false, additions: 12, deletions: 3, ...more } });

it("keeps every name a link gives out of the query text", () => {
  const args = pullQuery(["acme/app/7", "acme/site.js/8"]);
  expect(args.find((one) => one.startsWith("query="))).not.toMatch(/acme|site/);
  expect(args).toEqual(expect.arrayContaining(["o0=acme", "r1=site.js", "n1=8"]));
});

it("reads open, draft, merged and closed, and leaves out what GitHub hides", async () => {
  const run = vi.fn(async () => JSON.stringify({ data: { p0: pull("OPEN"), p1: pull("OPEN", { isDraft: true }), p2: pull("MERGED"), p3: pull("CLOSED"), p4: null }, errors: [{}] }));
  const pulls = await createPullReader({ run })(["Acme/App/1", "acme/app/2", "acme/app/3", "acme/app/4", "acme/secret/5", "../x/1", "acme/app/0"]);
  expect(Object.entries(pulls).map(([key, one]) => [key, one.state])).toEqual([["acme/app/1", "open"], ["acme/app/2", "draft"], ["acme/app/3", "merged"], ["acme/app/4", "closed"]]);
  expect(pulls["acme/app/1"]).toEqual({ state: "open", title: "Faster start", additions: 12, deletions: 3 });
  expect(run).toHaveBeenCalledOnce();
});

it("asks again only once an answer is old: a minute for open, an hour for merged", async () => {
  let at = 0;
  const run = vi.fn(async (args: readonly string[]) => JSON.stringify({ data: Object.fromEntries(args.filter((one) => /^n\d+=/.test(one)).map((one, i) => [`p${i}`, pull(one.endsWith("=1") ? "OPEN" : "MERGED")])) }));
  const read = createPullReader({ run, now: () => at });
  await read(["a/b/1", "a/b/2"]);
  await read(["a/b/1", "a/b/2"]);
  expect(run).toHaveBeenCalledTimes(1);
  at = 61_000;
  await read(["a/b/1", "a/b/2"]);
  expect(run.mock.calls[1]![0]).toEqual(expect.arrayContaining(["n0=1"]));
  expect(run.mock.calls[1]![0]).not.toContain("n1=2");
});

it("answers nothing, and waits before trying again, without a signed-in GitHub CLI", async () => {
  let at = 0;
  const run = vi.fn(async () => null);
  const read = createPullReader({ run, now: () => at });
  expect(await read(["a/b/1"])).toEqual({});
  await read(["a/b/2"]);
  expect(run).toHaveBeenCalledOnce();
  at = 2 * 60_000;
  await read(["a/b/2"]);
  expect(run).toHaveBeenCalledTimes(2);
});
