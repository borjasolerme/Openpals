import { afterEach, describe, expect, it } from "vitest";

import type { McpServerSpec } from "../contracts.ts";
import { startFakeHttpMcp, type FakeHttpMcp, type FakeHttpMcpOptions } from "../testing/fake-http-mcp-server.ts";
import { createScriptServers, listedToolReads, serverAnswer } from "./routine-script-servers.ts";

const started: FakeHttpMcp[] = [];
afterEach(async () => { for (const fake of started.splice(0)) await fake.close(); });

const signal = new AbortController().signal;
const json = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

async function added(name: string, options: FakeHttpMcpOptions, allows: (server: string, tool: string) => boolean = () => true) {
  const fake = await startFakeHttpMcp(options);
  started.push(fake);
  const servers = createScriptServers({
    servers: async () => ({ [name]: { type: "http", url: fake.url, headers: {} } as McpServerSpec }),
    allows: (_botId, server, tool) => allows(server, tool), folder: () => process.cwd(),
  }, "bot-1");
  return { fake, servers };
}

describe("which listed tools only read", () => {
  it("follows the server's marks first, then the tool's name", () => {
    expect(listedToolReads({ name: "list_issues" })).toBe(true);
    expect(listedToolReads({ name: "issues", annotations: { readOnlyHint: true } })).toBe(true);
    expect(listedToolReads({ name: "issues" })).toBe(false);
    expect(listedToolReads({ name: "create_issue" })).toBe(false);
    expect(listedToolReads({ name: "get_and_clear", annotations: { readOnlyHint: false } })).toBe(false);
    expect(listedToolReads({ name: "list_issues", annotations: { readOnlyHint: true, destructiveHint: true } })).toBe(false);
  });
});

describe("a server's answer", () => {
  it("is its structured data, else its text as JSON, else the text, and an error throws", () => {
    expect(serverAnswer("t", { structuredContent: { a: 1 }, content: [] })).toEqual({ a: 1 });
    expect(serverAnswer("t", json({ b: 2 }))).toEqual({ b: 2 });
    expect(serverAnswer("t", { content: [{ type: "text", text: "plain" }] })).toBe("plain");
    expect(() => serverAnswer("t", { isError: true, content: [{ type: "text", text: "not signed in" }] })).toThrow("not signed in");
  });
});

describe("a routine script's added servers", () => {
  it("read a listed tool, over one connection for the run", async () => {
    const { fake, servers } = await added("linear", { tools: [{ name: "list_issues" }], callResult: () => json({ issues: [{ id: 1 }] }) });
    expect(await servers.call({ server: "linear", tool: "list_issues", args: { open: true }, signal })).toEqual({ issues: [{ id: 1 }] });
    await servers.call({ server: "linear", tool: "list_issues", args: {}, signal });
    expect(fake.calls).toEqual([expect.objectContaining({ name: "list_issues", arguments: { open: true } }), expect.objectContaining({ name: "list_issues" })]);
    servers.close();
  });

  it("never call a tool that may change something, one it does not list, one the bot may not use, or another server", async () => {
    const { fake, servers } = await added("linear", { tools: [{ name: "create_issue" }, { name: "get_secret" }] }, (_server, tool) => tool !== "get_secret");
    await expect(servers.call({ server: "linear", tool: "create_issue", args: {}, signal })).rejects.toThrow("only reads");
    await expect(servers.call({ server: "linear", tool: "get_nothing", args: {}, signal })).rejects.toThrow("has no tool");
    await expect(servers.call({ server: "linear", tool: "get_secret", args: {}, signal })).rejects.toThrow("may not use");
    await expect(servers.call({ server: "notion", tool: "get_page", args: {}, signal })).rejects.toThrow("It has: linear.");
    expect(fake.calls).toEqual([]);
    servers.close();
  });

  it("read a connected app through an added Composio server, and refuse to change it", async () => {
    const { fake, servers } = await added("composio-personal", { tools: [{ name: "COMPOSIO_MULTI_EXECUTE_TOOL", inputSchema: { type: "object", properties: { tools: {}, sync_response_to_workbench: {} } } }], callResult: () => json({ successful: true }) });
    expect(await servers.hasApps()).toBe(true);
    expect(await servers.appCall({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", args: { max_results: 5 }, account: "gmail_work", signal })).toMatchObject(json({ successful: true }));
    expect(fake.calls[0]).toMatchObject({ name: "COMPOSIO_MULTI_EXECUTE_TOOL", arguments: { sync_response_to_workbench: false, tools: [{ tool_slug: "GMAIL_FETCH_EMAILS", account: "gmail_work", arguments: { max_results: 5 } }] } });
    await expect(servers.appCall({ app: "gmail", tool: "GMAIL_SEND_EMAIL", args: {}, signal })).rejects.toThrow("only reads");
    await expect(servers.call({ server: "composio-personal", tool: "COMPOSIO_MULTI_EXECUTE_TOOL", args: {}, signal })).rejects.toThrow("tools.app");
    expect(fake.calls).toHaveLength(1);
    servers.close();
  });

  it("offer no apps without a Composio server", async () => {
    const { servers } = await added("linear", { tools: [] });
    expect(await servers.hasApps()).toBe(false);
  });
});
