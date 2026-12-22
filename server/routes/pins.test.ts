import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import type { VisibleSet } from "../bot-visibility.ts";
import { json, readBody } from "../harness/http.ts";
import { nextPinRank, type PinStore } from "../pins.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createPinRoutes } from "./pins.ts";
import { dispatchRoutes } from "./table.ts";

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

type Item = { id: string; pinned?: boolean; pinRank?: number };

async function fixture({ bots, groups = [], hidden = [] }: { bots: Item[]; groups?: Item[]; hidden?: string[] }) {
  const patched: string[] = [];
  const patch = (list: Item[]) => (id: string, change: Partial<Item>) => {
    patched.push(id);
    return Object.assign(list.find((item) => item.id === id)!, change);
  };
  const store = {
    bots, groups,
    bot: (id: string) => bots.find((item) => item.id === id),
    group: (id: string) => groups.find((item) => item.id === id),
    patchBot: patch(bots), patchGroup: patch(groups),
  } as unknown as PinStore;
  const sees = (id: string) => !hidden.includes(id);
  const routes = [createPinRoutes({ store, visibleFor: () => ({ bot: sees, group: sees }) as unknown as VisibleSet })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const auth = { kind: "loopback", scopes: ["admin", "client"] } as RequestAuth;
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const put = async (body: unknown) => {
    const response = await fetch(`${base}/api/pins`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  return { put, store, patched };
}

const pin = (id: string, pinRank?: number): Item => ({ id, pinned: true, pinRank });

describe("PUT /api/pins", () => {
  it("pins a bot at the place it was dropped, among bots and groups alike", async () => {
    const { put, patched } = await fixture({ bots: [pin("a", 0), pin("b", 2), { id: "c" }], groups: [pin("room", 1)] });
    expect(await put({ pinned: ["a", "c", "room", "b"] })).toEqual({ status: 200, body: { pinned: ["a", "c", "room", "b"] } });
    expect(patched).toEqual(["c", "room", "b"]);
  });

  it("orders pins that never had a place after those that do", async () => {
    const { put, store } = await fixture({ bots: [pin("a"), pin("b", 0), { id: "c" }] });
    expect(nextPinRank(store)).toBe(1);
    expect((await put({ pinned: ["c"] })).body).toEqual({ pinned: ["b", "a", "c"] });
  });

  it("unpins, and keeps a pin another device made that this one did not know of", async () => {
    const { put, store } = await fixture({ bots: [pin("a", 0), pin("b", 1), pin("new", 2)] });
    expect((await put({ pinned: ["b"], unpinned: ["a"] })).body).toEqual({ pinned: ["b", "new"] });
    expect(store.bot("a")?.pinned).toBe(false);
  });

  it("unpins the last one", async () => {
    const { put } = await fixture({ bots: [pin("a", 0)] });
    expect((await put({ pinned: [], unpinned: ["a"] })).body).toEqual({ pinned: [] });
  });

  it("answers a hidden conversation as it does a missing one, and never lists it", async () => {
    const { put, patched } = await fixture({ bots: [pin("secret", 0), pin("a", 1), pin("b", 2)], hidden: ["secret"] });
    expect(await put({ pinned: ["secret"] })).toEqual({ status: 400, body: { error: "unknown bot or group: secret" } });
    expect(await put({ pinned: ["nope"] })).toEqual({ status: 400, body: { error: "unknown bot or group: nope" } });
    expect(patched).toEqual([]);
    expect((await put({ pinned: ["b", "a"] })).body).toEqual({ pinned: ["b", "a"] });
  });

  it.each([{}, { pinned: "a" }, { pinned: ["a", "a"] }, { pinned: ["a"], unpinned: ["a"] }, { pinned: ["a"], extra: 1 }])("refuses %j", async (body) => {
    const { put } = await fixture({ bots: [{ id: "a" }] });
    expect((await put(body)).status).toBe(400);
  });
});
