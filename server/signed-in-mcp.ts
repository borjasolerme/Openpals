// URL MCP servers a person signed in to, as an engine reaches them: at this server's loopback address, with a bearer of
// their own. The sign-in's token is added to each request here, so one that ends during a turn is renewed while the
// engine keeps its connection.
// Security: a bearer belongs to one bot in one conversation, and every request reads that bot's servers as they are now.
import { createHash } from "node:crypto";
import { request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from "node:http";
import { request as httpsRequest } from "node:https";

import type { McpServerSpec } from "./contracts.ts";
import { failure, type RpcId } from "./harness-mcp-request.ts";
import type { InternalCapability } from "./internal-capability.ts";
import type { McpOAuthManager } from "./mcp-oauth.ts";
import { PASS, type RouteHandler } from "./routes/table.ts";

export const SIGNED_IN_MCP_PATH = "/api/internal/signed-in-mcp/";
const ADDRESS = /^([a-z][a-z0-9_-]{0,31})\/([a-f0-9]{16})$/;
/** The body is held so a refused request can be sent again. */
const MAX_BODY_BYTES = 16 * 1024 * 1024;
const NOT_FORWARDED = new Set([
  "authorization", "cookie", "host", "content-length", "connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade",
  "proxy-authorization", "proxy-connection", "expect",
]);

export interface Conversation { botId: string; threadId: string }

export interface SignedInMcpDeps {
  /** This server's own loopback address, `http://127.0.0.1:<port>`. */
  origin: string;
  oauth: Pick<McpOAuthManager, "accessToken" | "authState" | "renewableSince" | "renewRefused" | "renewalHelped">;
  /** The server as this bot may use it now; undefined when it is off, gone or not the bot's to use. */
  server(at: Conversation, name: string): McpServerSpec | undefined;
  mint(capability: Omit<InternalCapability, "orphanExpiresAt">): string;
  /** Whose bearer an Authorization header carries. */
  holder(authorization: string | undefined): Conversation | null;
}

type SignedInServer = Extract<McpServerSpec, { url: string }>;

const markOf = (server: SignedInServer, since: number) =>
  createHash("sha256").update(JSON.stringify([server.url, server.type, since])).digest("hex").slice(0, 16);

const changedText = (name: string) => `The MCP server "${name}" was changed, turned off or signed in to again while you worked, so nothing ran. Don't retry: as it is set now, it works from the next message.`;
const signInText = (name: string) => `The sign-in to the MCP server "${name}" has ended, so nothing ran. Don't retry. Call mcp_server with action sign_in and name ${name}, then end your turn; if you can't, tell the person to sign in to ${name} in Apps, MCP servers.`;
const refusedText = (name: string) => `The MCP server "${name}" refused its sign-in even after it was renewed (HTTP 401), so nothing ran. Don't retry: tell the person to check the account's access, or to sign in to ${name} again in Apps, MCP servers.`;
const notRenewedText = (name: string) => `The sign-in to the MCP server "${name}" could not be renewed because its sign-in service did not answer, so nothing ran. Try once more in a minute; if it still fails, tell the person.`;
const unreachableText = (name: string) => `The MCP server "${name}" could not be reached, or closed the connection before answering. If this call changes something, check whether it took effect before repeating it.`;

async function readRaw(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks);
}

/** Never answers 401: Claude Code (2.1.292) starts a sign-in of its own on one. */
function refuse(req: IncomingMessage, res: ServerResponse, body: Buffer | null, text: string): void {
  if (res.headersSent || res.destroyed) { res.destroy(); return; }
  if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }).end(); return; }
  let parsed: unknown;
  try { parsed = JSON.parse(body?.toString("utf8") ?? ""); } catch { parsed = null; }
  const frames = (Array.isArray(parsed) ? parsed : [parsed]) as Array<{ id?: RpcId; method?: unknown } | null>;
  const replies = frames.flatMap((frame) => frame && typeof frame === "object" && frame.id !== undefined ? [failure(frame.id, frame.method, text)] : []);
  if (!replies.length) { res.writeHead(202).end(); return; }
  res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(Array.isArray(parsed) ? replies : replies[0]));
}

function forward(req: IncomingMessage, res: ServerResponse, server: SignedInServer, search: string, token: string, body: Buffer): Promise<IncomingMessage> {
  const target = new URL(server.url);
  if (search.length > 1) target.search = target.search ? `${target.search}&${search.slice(1)}` : search;
  const headers: OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(req.headers)) if (value !== undefined && !NOT_FORWARDED.has(key)) headers[key] = value;
  for (const [key, value] of Object.entries(server.headers)) headers[key.toLowerCase()] = value;
  headers.authorization = `Bearer ${token}`;
  if (body.length) headers["content-length"] = body.length;
  return new Promise((resolve, reject) => {
    const sent = (target.protocol === "https:" ? httpsRequest : httpRequest)(target, { method: req.method, headers }, resolve);
    sent.on("error", reject);
    res.once("close", () => sent.destroy());
    sent.end(body);
  });
}

function relay(answer: IncomingMessage, res: ServerResponse): void {
  const headers: OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(answer.headers)) {
    if (value !== undefined && key !== "connection" && key !== "keep-alive" && key !== "transfer-encoding") headers[key] = value;
  }
  res.writeHead(answer.statusCode ?? 502, headers);
  res.flushHeaders();
  answer.on("error", () => res.destroy());
  answer.on("close", () => { if (!answer.complete) res.destroy(); });
  answer.pipe(res);
}

export type SignedInMcp = ReturnType<typeof createSignedInMcp>;

export function createSignedInMcp(deps: SignedInMcpDeps) {
  const { oauth } = deps;

  /** A turn's servers, those with a sign-in this server can renew at its own address. The address and bearer stay the same
   * through every renewal, so a warm engine stays warm. */
  const mount = (custom: Record<string, McpServerSpec>, turn: Conversation & { generation: string }): Record<string, McpServerSpec> => {
    let bearer: string | undefined;
    return Object.fromEntries(Object.entries(custom).map(([name, server]): [string, McpServerSpec] => {
      if (!("url" in server) || server.type !== "http") return [name, server];
      const since = oauth.renewableSince(name, server.url);
      if (since === null) return [name, server];
      bearer ??= deps.mint({ ...turn, kind: "signed-in", depth: 0, skillAuthoring: false, createdBots: 0, openedThreads: 0 });
      return [name, { type: "http", url: `${deps.origin}${SIGNED_IN_MCP_PATH}${name}/${markOf(server, since)}`, headers: { authorization: `Bearer ${bearer}` } }];
    }));
  };

  const route: RouteHandler = async ({ req, res, url, path, method, json }) => {
    if (!path.startsWith(SIGNED_IN_MCP_PATH)) return PASS;
    const [, name, mark] = ADDRESS.exec(path.slice(SIGNED_IN_MCP_PATH.length)) ?? [];
    const at = deps.holder(req.headers.authorization);
    if (!name || !at) {
      req.resume();
      return json(res, name ? 403 : 404, { error: name ? "this conversation's access to its MCP servers has ended" : "no such MCP server" });
    }
    if (method !== "POST" && method !== "GET" && method !== "DELETE") { req.resume(); return json(res, 405, { error: "method not allowed" }); }
    const body = await readRaw(req);
    if (!body) return json(res, 413, { error: "the request is too large" });
    const say = (text: string) => refuse(req, res, body, text);

    const server = deps.server(at, name);
    if (!server || !("url" in server)) return say(changedText(name));
    const signedIn = () => oauth.authState(name, server.url) === "signed-in";
    if (!signedIn()) return say(signInText(name));
    const since = oauth.renewableSince(name, server.url);
    if (since === null || markOf(server, since) !== mark) return say(changedText(name));
    const token = await oauth.accessToken(name, server.url);
    if (!token) return say(signedIn() ? notRenewedText(name) : signInText(name));

    try {
      let answer = await forward(req, res, server, url.search, token, body);
      if (answer.statusCode === 401) {
        answer.resume();
        const renewed = await oauth.renewRefused(name, server.url, token);
        if (!renewed.token) return say(!signedIn() ? signInText(name) : renewed.answered ? refusedText(name) : notRenewedText(name));
        answer = await forward(req, res, server, url.search, renewed.token, body);
        if (answer.statusCode === 401) { answer.resume(); return say(refusedText(name)); }
        oauth.renewalHelped(name, server.url);
      }
      relay(answer, res);
    } catch {
      say(unreachableText(name));
    }
  };

  return { mount, route };
}
