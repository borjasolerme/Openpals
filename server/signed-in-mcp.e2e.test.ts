import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { launchVerificationServer, runControlOpenpals } from "../scripts/control-openpals.ts";
import { startFakeHttpMcp } from "./testing/fake-http-mcp-server.ts";
import { startFakeOAuth } from "./testing/fake-oauth-server.ts";

it("a sign-in that ends while the bot works is renewed under the running engine, which never sees its token", async () => {
  const oauth = await startFakeOAuth();
  const refused = new Set<string>();
  const crm = await startFakeHttpMcp({
    acceptBearer: (value) => oauth.isValid(value) && !refused.has(value!), wwwAuthenticate: oauth.challenge, tools: [{ name: "find_contact" }],
  });
  const scratch = mkdtempSync(join(tmpdir(), "openpals-signed-in-e2e-"));
  const calls = join(scratch, "tool-calls.json");
  writeFileSync(calls, "[]");
  const fixture = await launchVerificationServer({ ...process.env, FAKE_CLAUDE_TOOL_CALLS_FILE: calls });
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(fixture.info.url + path, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() as any };
  };
  const turn = async (bot: { id: string }, scripted: unknown[]) => {
    writeFileSync(calls, JSON.stringify(scripted));
    rmSync(fixture.fixtureDumpPath, { force: true });
    await runControlOpenpals(["send", "--bot", bot.id, "--text", "Find Ana in the CRM.", "--url", fixture.info.url]);
    await expect.poll(() => existsSync(fixture.fixtureDumpPath), { timeout: 20_000 }).toBe(true);
    const dump = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8"));
    expect(await runControlOpenpals(["wait", "--bot", bot.id, "--timeout", "40", "--url", fixture.info.url])).toMatchObject({ status: "settled" });
    return dump.mcpConfig.mcpServers.crm as { type: string; url: string; headers: Record<string, string> };
  };
  const token = () => JSON.parse(readFileSync(join(fixture.info.dataDir, "mcp-oauth.json"), "utf8")).servers.crm.tokens.access as string;
  const find = { server: "crm", name: "find_contact", input: { name: "Ana" } };
  try {
    expect((await api("POST", "/api/mcp/servers", { name: "crm", type: "http", url: crm.url, enabled: false })).status).toBeLessThan(300);
    const started = (await api("POST", "/api/mcp/servers/crm/sign-in")).body.auth;
    expect(await (await fetch(started.authorizationUrl)).text()).toContain("Signed in");
    expect((await api("PATCH", "/api/mcp/servers/crm", { enabled: true })).status).toBe(200);
    const bot = (await api("POST", "/api/bots", { name: "Scout" })).body.bot as { id: string; threadId: string };

    const first = token();
    const mounted = await turn(bot, [find]);
    expect(mounted).toMatchObject({ type: "http", url: expect.stringContaining(`${fixture.info.url.replace("localhost", "127.0.0.1")}/api/internal/signed-in-mcp/crm/`) });
    expect(JSON.stringify(mounted)).not.toContain(first);
    expect(crm.calls).toHaveLength(1);

    refused.add(`Bearer ${first}`);
    const again = await turn(bot, [find]);
    expect(again, "the same launch, so a warm engine is kept").toEqual(mounted);
    expect(crm.calls).toHaveLength(2);
    expect(token()).not.toBe(first);
    expect(oauth.counts.refresh).toBe(1);
    const transcript = JSON.stringify((await api("GET", `/api/threads/${bot.threadId}/messages?limit=50`)).body);
    expect(transcript).toContain("remote execution recorded");
    expect(transcript).not.toContain(token());

    const ask = (headers: Record<string, string>) => fetch(mounted.url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    expect(await (await ask(mounted.headers)).json(), "between turns too").toMatchObject({ result: { tools: [{ name: "find_contact" }] } });
    expect((await ask({ authorization: "Bearer nobody" })).status).toBe(403);
    await api("PATCH", "/api/mcp/servers/crm", { enabled: false });
    expect(JSON.stringify(await (await ask(mounted.headers)).json())).toContain("works from the next message");
  } finally {
    await fixture.close();
    await crm.close();
    await oauth.close();
    rmSync(scratch, { recursive: true, force: true });
  }
}, 90_000);
