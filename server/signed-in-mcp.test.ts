import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { McpServerSpec } from "./contracts.ts";
import { McpOAuthManager } from "./mcp-oauth.ts";
import { dispatchRoutes, type RouteContext } from "./routes/table.ts";
import { createSignedInMcp } from "./signed-in-mcp.ts";
import { startFakeHttpMcp, type FakeHttpMcp, type FakeHttpMcpOptions } from "./testing/fake-http-mcp-server.ts";
import { startFakeOAuth, type FakeOAuth, type FakeOAuthOptions } from "./testing/fake-oauth-server.ts";

const AT = { botId: "bot-1", threadId: "thread-1" };
let dir: string, file: string, oauth: FakeOAuth, mcp: FakeHttpMcp, manager: McpOAuthManager, harness: Server;
let servers: Record<string, McpServerSpec>;
let refusing: (authorization: string | undefined) => boolean;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "openpals-signed-in-")); file = join(dir, "mcp-oauth.json"); refusing = () => false; });
afterEach(async () => {
  manager.dispose();
  harness.closeAllConnections();
  await new Promise((resolve) => harness.close(resolve));
  await mcp.close();
  await oauth.close();
  rmSync(dir, { recursive: true, force: true });
});

const json = (res: RouteContext["res"], status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body)); };

async function setup(options: { oauth?: FakeOAuthOptions; mcp?: FakeHttpMcpOptions } = {}) {
  oauth = await startFakeOAuth(options.oauth);
  mcp = await startFakeHttpMcp({ acceptBearer: (value) => oauth.isValid(value) && !refusing(value), wwwAuthenticate: oauth.challenge, tools: [{ name: "remote_echo" }], ...options.mcp });
  manager = new McpOAuthManager({ file });
  servers = { docs: { type: "http", url: mcp.url, headers: { "x-team": "blue" } } };
  let signedIn: ReturnType<typeof createSignedInMcp>;
  harness = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    void dispatchRoutes([(ctx) => signedIn.route(ctx)], { req, res, url, path: url.pathname, method: req.method ?? "GET", json } as RouteContext);
  });
  await new Promise<void>((resolve) => harness.listen(0, "127.0.0.1", resolve));
  signedIn = createSignedInMcp({
    origin: `http://127.0.0.1:${(harness.address() as AddressInfo).port}`,
    oauth: manager,
    server: (at, name) => (at.botId === AT.botId ? servers[name] : undefined),
    mint: () => "bearer-1",
    holder: (authorization) => (authorization === "Bearer bearer-1" ? AT : null),
  });
  await signIn();
  return (custom = servers) => signedIn.mount(custom, { ...AT, generation: "g" });
}

async function signIn() {
  const started = await manager.start("docs", mcp.url);
  await (await fetch(started.authorizationUrl!)).text();
  await expect.poll(() => manager.status("docs", started.flowId)?.phase).toBe("succeeded");
}

const stored = () => JSON.parse(readFileSync(file, "utf8")).servers.docs;
function edit(change: (record: any) => void) {
  const all = JSON.parse(readFileSync(file, "utf8"));
  change(all.servers.docs);
  writeFileSync(file, JSON.stringify(all));
}

async function call(server: McpServerSpec, method = "tools/call", headers: Record<string, string> = {}) {
  if (!("url" in server)) throw new Error("not a URL server");
  const response = await fetch(server.url, {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...server.headers, ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 7, method, params: method === "tools/call" ? { name: "remote_echo", arguments: {} } : {} }),
  });
  return { status: response.status, body: await response.json() as any };
}
const said = (answer: { body: any }) => answer.body.result.content[0].text as string;

it("gives the engine this server's address, and the server the person's sign-in with its own headers", async () => {
  const mount = await setup();
  const { docs } = mount();
  const { access } = stored().tokens;
  expect(JSON.stringify(docs)).not.toContain(access);
  expect(docs).toMatchObject({ type: "http", url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/api\/internal\/signed-in-mcp\/docs\/[a-f0-9]{16}$/), headers: { authorization: "Bearer bearer-1" } });
  const answer = await call(docs!, "tools/call", { cookie: "session=1", "mcp-protocol-version": "2025-06-18" });
  expect(answer).toMatchObject({ status: 200, body: { id: 7, result: { content: [{ type: "text" }] } } });
  expect(mcp.seenHeaders.at(-1)).toMatchObject({ authorization: `Bearer ${access}`, "x-team": "blue", "mcp-protocol-version": "2025-06-18" });
  expect(mcp.seenHeaders.at(-1)).not.toHaveProperty("cookie");
});

it("renews a sign-in that ends or is refused during the turn, sends the call again, and keeps the engine's address", async () => {
  const mount = await setup();
  const before = mount();
  const first = stored().tokens.access as string;
  edit((record) => { record.tokens.expiresAt = Date.now() - 1; });
  expect((await call(before.docs!)).body.result.isError).toBeFalsy();
  const second = stored().tokens.access as string;
  expect(second).not.toBe(first);

  refusing = (value) => value === `Bearer ${second}`;
  const answers = await Promise.all([call(before.docs!), call(before.docs!), call(before.docs!)]);
  for (const answer of answers) expect(answer.body.result.isError).toBeFalsy();
  expect(oauth.counts.refresh).toBe(2);
  expect(mcp.calls).toHaveLength(4);
  expect(mount()).toEqual(before);

  const third = stored().tokens.access as string;
  refusing = (value) => value === `Bearer ${third}`;
  expect((await call(before.docs!)).body.result.isError, "refused again within the minute, though the last renewal worked").toBeFalsy();
  expect(oauth.counts.refresh).toBe(3);
});

it("says in words, never with a 401, when a renewed sign-in is still refused", async () => {
  const mount = await setup();
  refusing = () => true;
  const { docs } = mount();
  for (let i = 0; i < 2; i++) {
    const answer = await call(docs!);
    expect(answer.status).toBe(200);
    expect(answer.body.result.isError).toBe(true);
    expect(said(answer)).toContain("refused its sign-in even after it was renewed");
  }
  expect(oauth.counts.refresh).toBe(1);
  expect((await call(docs!, "tools/list")).body.error.message).toContain("refused its sign-in");
});

it("asks for a new sign-in when this one has ended for good", async () => {
  const mount = await setup();
  const { docs } = mount();
  oauth.options.rejectRefresh = true;
  edit((record) => { record.tokens.expiresAt = Date.now() - 1; });
  expect(said(await call(docs!))).toContain("Call mcp_server with action sign_in and name docs");
  expect(manager.authState("docs", mcp.url)).toBe("needs-sign-in");
});

it("waits once for a sign-in service that does not answer, not on every call", async () => {
  const mount = await setup();
  const { docs } = mount();
  edit((record) => { record.tokens.expiresAt = Date.now() - 1; record.tokenEndpoint = "http://127.0.0.1:1/token"; });
  expect(said(await call(docs!))).toContain("could not be renewed because its sign-in service did not answer");
  edit((record) => { record.tokenEndpoint = `${oauth.issuer}/token`; });
  expect(said(await call(docs!))).toContain("Try once more in a minute");
  expect(oauth.counts.refresh).toBe(0);
  edit((record) => { record.tokens.expiresAt = Date.now() + 30_000; });
  expect((await call(docs!)).body.result.isError).toBeFalsy();
});

it("runs nothing for another conversation, or once the server is off, moved or signed in to again", async () => {
  const mount = await setup();
  const { docs } = mount();
  expect((await call(docs!, "tools/call", { authorization: "Bearer other" })).status).toBe(403);
  const saved = servers;
  servers = {};
  expect(said(await call(docs!))).toContain("was changed, turned off or signed in to again");
  servers = saved;
  await signIn();
  expect(said(await call(docs!))).toContain("works from the next message");
  expect((await call(mount().docs!)).body.result.isError).toBeFalsy();
  expect(mcp.calls).toHaveLength(1);
});

it("passes an event stream on, and answers in words when the server cannot be reached", async () => {
  const mount = await setup({ mcp: { listChangedOnCall: true } });
  const { docs } = mount();
  if (!("url" in docs!)) throw new Error("not a URL server");
  const stream = await fetch(docs.url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...docs.headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "remote_echo", arguments: {} } }) });
  expect(stream.headers.get("content-type")).toContain("text/event-stream");
  expect(await stream.text()).toContain("list_changed");
  await mcp.close();
  expect(said(await call(docs))).toContain("could not be reached");
});

it("leaves other servers as they are: a key, a sign-in nothing can renew, the older SSE transport", async () => {
  const mount = await setup();
  const others: Record<string, McpServerSpec> = {
    key: { type: "http", url: "https://key.example/mcp", headers: { Authorization: "Bearer k" } },
    docs: { type: "sse", url: mcp.url, headers: {} },
    files: { command: "node", args: [], env: {} },
  };
  expect(mount(others)).toEqual(others);
  edit((record) => { delete record.tokens.refresh; });
  expect(mount()).toEqual(servers);
});
