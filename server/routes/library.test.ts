import { mkdirSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { LibraryState } from "../../shared/library.ts";
import { SEES_EVERYTHING, VisibleSet } from "../bot-visibility.ts";
import { DATA_DIR } from "../config.ts";
import { json, readBody } from "../harness/http.ts";
import { libraryStars } from "../library-stars.ts";
import { closeMessageDb, closeMessageSearch } from "../message-db.ts";
import type { RequestAuth } from "../request-auth.ts";
import { Store } from "../store.ts";
import { createLibraryRoutes } from "./library.ts";
import { dispatchRoutes } from "./table.ts";

const owner: RequestAuth = { kind: "loopback", scopes: ["admin", "client"] };
let server: Server, base: string, store: Store, visible: () => VisibleSet;

beforeEach(async () => {
  await closeMessageSearch();
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  store = new Store(() => ({ instanceId: "fake", model: "test" }));
  visible = () => new VisibleSet(store.bots, store.groups, SEES_EVERYTHING);
  const routes = [createLibraryRoutes({ store, visibleFor: () => visible() })];
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    void dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth: owner, json, readBody }).then((handled) => { if (!handled) json(res, 418, {}); });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise((done) => server.close(done));
  await closeMessageSearch();
});

const bot = () => store.createBot({ name: "Iris", modelSelection: { instanceId: "fake", model: "test" } });
const library = async (id: string, kind = "bots") => (await (await fetch(`${base}/api/${kind}/${id}/library`)).json() as LibraryState).items;
const star = (id: string, body: unknown) => fetch(`${base}/api/bots/${id}/library/star`, { method: "PUT", body: JSON.stringify(body) });
const says = (threadId: string, text: string, extra = {}) => store.appendMessage(threadId, { role: "bot", kind: "text", text, ...extra });

it("lists the files a bot linked, once each at their newest, and nothing else said", async () => {
  const iris = bot();
  says(iris.threadId, "First draft: [plan](/work/plan.md)");
  says(iris.threadId, "See [the site](https://example.com/a.pdf) and [this heading](#top).");
  store.appendMessage(iris.threadId, { role: "user", kind: "text", text: "Mine: [notes](/work/notes.md)" });
  const last = says(iris.threadId, "Done: [plan](/work/plan.md) and [sheet](/work/out/March%20figures.xlsx)");
  const items = await library(iris.id);
  expect(items.map((item) => item.name).sort()).toEqual(["March figures.xlsx", "plan.md"]);
  expect(items.every((item) => item.messageId === last.id && item.threadId === iris.threadId && item.kind === "file")).toBe(true);
});

it("keeps a star on a file through its next version, and drops it when asked or when the bot is deleted", async () => {
  const iris = bot();
  says(iris.threadId, "[plan](/work/plan.md)");
  const [plan] = await library(iris.id);
  expect((await star(iris.id, { key: plan!.key, starred: true })).status).toBe(200);
  says(iris.threadId, "Changed: [plan](/work/plan.md)");
  expect(await library(iris.id)).toMatchObject([{ key: plan!.key, starred: true }]);
  await star(iris.id, { key: plan!.key, starred: false });
  expect((await library(iris.id))[0]).not.toHaveProperty("starred");
  expect((await star(iris.id, { starred: true })).status).toBe(400);
  await star(iris.id, { key: plan!.key, starred: true });
  store.deleteBot(iris.id);
  expect(libraryStars(iris.id).size).toBe(0);
});

it("shows only what the asker may see", async () => {
  const iris = bot();
  says(iris.threadId, "[plan](/work/plan.md)");
  expect((await fetch(`${base}/api/bots/nobody/library`)).status).toBe(404);
  expect((await fetch(`${base}/api/groups/${iris.id}/library`)).status).toBe(404);
  const seen = visible();
  visible = () => Object.assign(Object.create(seen) as VisibleSet, { thread: () => undefined });
  expect(await library(iris.id), "a conversation this session may not see").toEqual([]);
  visible = () => Object.assign(Object.create(seen) as VisibleSet, { bot: () => undefined });
  expect((await fetch(`${base}/api/bots/${iris.id}/library`)).status).toBe(404);
  expect((await star(iris.id, { key: "file:x", starred: true })).status).toBe(404);
});
