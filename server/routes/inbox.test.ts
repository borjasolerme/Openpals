import { mkdirSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { InboxState } from "../../shared/inbox.ts";
import { SEES_EVERYTHING, VisibleSet } from "../bot-visibility.ts";
import { DATA_DIR } from "../config.ts";
import { json, readBody } from "../harness/http.ts";
import { createRoutineReminders } from "../host/routine-reminders.ts";
import { closeMessageDb } from "../message-db.ts";
import { logNotification, recentNotificationLog } from "../notification-log.ts";
import { buildNotification } from "../notify.ts";
import type { RequestAuth } from "../request-auth.ts";
import { Store } from "../store.ts";
import { createInboxRoutes } from "./inbox.ts";
import { dispatchRoutes } from "./table.ts";

const owner: RequestAuth = { kind: "loopback", scopes: ["admin", "client"] };
let server: Server, base: string, store: Store, hidden: Set<string>;
const broadcast = vi.fn();

beforeEach(async () => {
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  hidden = new Set();
  broadcast.mockClear();
  store = new Store(() => ({ instanceId: "fake", model: "test" }));
  const routes = [createInboxRoutes({
    visibleFor: () => new VisibleSet(store.bots, store.groups, SEES_EVERYTHING), shown: () => (threadId) => !hidden.has(threadId), broadcast,
    sources: () => ({ bots: store.bots, groups: store.groups, routines: null, parked: [], engines: [] }),
  })];
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    void dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth: owner, json, readBody }).then((handled) => { if (!handled) json(res, 404, {}); });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => new Promise((done) => server.close(done)));

const read = async () => (await (await fetch(`${base}/api/inbox`)).json() as InboxState).items;
const done = (id: string) => fetch(`${base}/api/inbox/${id}/done`, { method: "POST" });
const bot = () => store.createBot({ name: "Iris", modelSelection: { instanceId: "fake", model: "test" } });

it("points a finished job at the message that says so, and takes it out for good when done", async () => {
  const iris = bot();
  const said = store.appendMessage(iris.threadId, { role: "bot", kind: "text", text: "**Informe listo**: 3 enlaces nuevos." });
  logNotification(buildNotification("done", iris, iris.threadId, "**Informe listo**: 3 enlaces nuevos.")!);
  const [item] = await read();
  expect(item).toMatchObject({ botName: "Iris", threadId: iris.threadId, messageId: said.id, needsYou: false });
  hidden.add(iris.threadId);
  expect(await read(), "a conversation this session may not see").toEqual([]);
  hidden.clear();
  expect(await (await done(item!.id)).json()).toEqual({ items: [] });
  expect(recentNotificationLog()[0]!.read).toBe(true);
  expect((await done(item!.id)).status).toBe(404);
});

it("a script's reminder is a line in its bot's chat, once a day", async () => {
  const iris = bot();
  let now = Date.now();
  const remind = createRoutineReminders({ store, now: () => now, notify: (notification) => { if (notification) logNotification(notification); } });
  expect(remind(iris.id, "La factura de netcup vence mañana")).toBe(true);
  expect(remind(iris.id, "La factura de netcup vence mañana")).toBe(false);
  const [message, ...more] = store.messagesFor(iris.threadId).filter((candidate) => candidate.role === "bot" && candidate.text?.includes("netcup"));
  expect(more).toEqual([]);
  expect(await read()).toMatchObject([{ text: "La factura de netcup vence mañana", messageId: message!.id }]);
  now += 24 * 60 * 60_000;
  expect(remind(iris.id, "La factura de netcup vence mañana")).toBe(true);
  expect(remind("gone", "Nada")).toBe(false);
});
