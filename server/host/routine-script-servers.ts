// The MCP servers a person added, as a routine's script reads them. Security invariant: a script only reads them. A call
// runs when the server lists the tool and marks it read-only, or gives no mark and the tool's name starts with a reading
// verb; a tool the server marks as writing or destructive never runs. The script gets the answer only, never the
// server's address, headers or sign-in, and a command server starts in the bot's box as it does for the bot's turns.
import type { McpServerSpec } from "../contracts.ts";
import { openAppClient, type AppClient } from "../mcp-app-connections.ts";
import { appFrame, MULTI_EXECUTE } from "../routine-script-app.ts";
import { connectorMetaTool, META_TOOL_REFUSAL } from "../routine-script-globals.ts";
import { isReadOnlyAction } from "../../shared/connector-scopes.ts";
import { isReadOnlyTool } from "../../shared/outbound.ts";

const TOOL_PAGES = 20;

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {});

export interface ScriptServersDeps {
  /** The servers the bot's own turns may use, with their sign-ins attached. */
  servers(botId: string): Promise<Record<string, McpServerSpec>>;
  /** Whether the bot's tool selection leaves it this tool. */
  allows(botId: string, server: string, tool: string): boolean;
  /** Where a command server starts. */
  folder(botId: string): string;
  open?: typeof openAppClient;
}

export interface ScriptServers {
  call(input: { server: string; tool: string; args: Json; signal: AbortSignal }): Promise<unknown>;
  /** Whether the person added a Composio server, so its connected apps can be read through it. */
  hasApps(): Promise<boolean>;
  /** One connected app's reading tool, through the Composio server the person added: the whole MCP result. */
  appCall(input: { app: string; tool: string; args: Json; account?: string; signal: AbortSignal }): Promise<Json>;
  close(): void;
}

/** Whether a listed tool only reads. */
export function listedToolReads(tool: { name: string; annotations?: unknown }): boolean {
  const marks = record(tool.annotations);
  if (marks.destructiveHint === true || marks.readOnlyHint === false) return false;
  return marks.readOnlyHint === true || isReadOnlyTool(tool.name);
}

/** A tool result as a script reads it: its structured data, else its text as JSON, else the text. */
export function serverAnswer(tool: string, result: unknown): unknown {
  const body = record(result);
  const text = (Array.isArray(body.content) ? body.content : []).map((part) => record(part).text).filter((part): part is string => typeof part === "string").join("\n");
  if (body.isError === true) throw new Error(text.slice(0, 300) || `${tool} failed`);
  if (body.structuredContent !== undefined) return body.structuredContent;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const isComposio = (name: string, spec: McpServerSpec): boolean => {
  if (!("url" in spec)) return false;
  if (name.toLowerCase().includes("composio")) return true;
  return URL.canParse(spec.url) && /(^|\.)composio\.dev$/iu.test(new URL(spec.url).hostname);
};

interface Connection { client: AppClient; tools: Map<string, Json> }

export function createScriptServers(deps: ScriptServersDeps, botId: string): ScriptServers {
  const ended = new AbortController();
  const connections = new Map<string, Promise<Connection>>();
  let listed: Promise<Record<string, McpServerSpec>> | undefined;
  const servers = () => (listed ??= deps.servers(botId));

  async function connect(name: string, spec: McpServerSpec): Promise<Connection> {
    const client = await (deps.open ?? openAppClient)(spec, { onNotification: () => {} }, false, ended.signal, { botId, cwd: deps.folder(botId) });
    if (ended.signal.aborted) {
      await client.close();
      throw new Error("The run ended.");
    }
    const tools = new Map<string, Json>();
    let cursor: unknown;
    for (let page = 0; page < TOOL_PAGES; page++) {
      const answer = record(await client.request("tools/list", cursor === undefined ? {} : { cursor }, ended.signal));
      for (const tool of (Array.isArray(answer.tools) ? answer.tools : []).map(record)) if (typeof tool.name === "string") tools.set(tool.name, tool);
      if (typeof answer.nextCursor !== "string" || !answer.nextCursor || answer.nextCursor === cursor) return { client, tools };
      cursor = answer.nextCursor;
    }
    throw new Error(`${name} lists more tools than a routine script reads.`);
  }

  function assertAllowed(server: string, tool: string): void {
    if (!deps.allows(botId, server, tool)) throw new Error(`This bot may not use ${tool} of ${server}.`);
  }

  async function connection(name: string): Promise<Connection> {
    const known = await servers();
    if (!Object.hasOwn(known, name)) {
      const names = Object.keys(known);
      throw new Error(`This bot has no added MCP server ${JSON.stringify(name)}. ${names.length ? `It has: ${names.join(", ")}.` : "It has none."}`);
    }
    const open = connections.get(name) ?? connect(name, known[name]!);
    connections.set(name, open);
    return open;
  }

  const composio = async () => Object.entries(await servers()).find(([name, spec]) => isComposio(name, spec))?.[0];

  return {
    async call({ server, tool, args, signal }) {
      if (connectorMetaTool("", tool)) throw new Error(META_TOOL_REFUSAL);
      assertAllowed(server, tool);
      const { client, tools } = await connection(server);
      const found = tools.get(tool);
      if (!found) throw new Error(`${server} has no tool ${tool}.`);
      if (!listedToolReads({ name: tool, annotations: found.annotations })) throw new Error(`${tool} of ${server} may change something, and a routine script only reads an added server. Return { send: { prompt } } to have the bot do it.`);
      return serverAnswer(tool, await client.request("tools/call", { name: tool, arguments: args }, signal));
    },
    hasApps: async () => await composio() !== undefined,
    async appCall({ app, tool, args, account, signal }) {
      const name = await composio();
      if (!name) throw new Error("This bot has no added Composio server.");
      const { slug, frame } = appFrame(tool, args, account, 0);
      if (!isReadOnlyAction(slug, app)) throw new Error(`${tool} may change something, and a routine script only reads the apps of an added server. Return { send: { prompt } } to have the bot do it.`);
      assertAllowed(name, MULTI_EXECUTE);
      const { client, tools } = await connection(name);
      const runner = tools.get(MULTI_EXECUTE);
      if (!runner) throw new Error(`${name} does not offer ${MULTI_EXECUTE}, so its connected apps can't be read from a script.`);
      const params = record(frame.params);
      const inWorkbench = Object.hasOwn(record(record(runner.inputSchema).properties), "sync_response_to_workbench") ? { sync_response_to_workbench: false } : {};
      return record(await client.request("tools/call", { ...params, arguments: { ...record(params.arguments), ...inWorkbench } }, signal));
    },
    close() {
      ended.abort();
      for (const open of connections.values()) void open.then(({ client }) => client.close()).catch(() => {});
      connections.clear();
    },
  };
}
