import { FORMER_TOOL_SERVER_NAMES } from "../electron/former-names.mjs";

/** Names Openpals gives its own MCP servers, now or before the rename; a custom server may not take one. */
export const RESERVED_MCP_NAMES: ReadonlySet<string> = new Set([
  "ogb",
  "computer",
  "agents",
  "composio",
  "data",
  "browser",
  "highlevel",
  "device",
  "phone",
  "dweb",
  "openpals",
  "openpals_connectors",
  "openpals_phone",
  ...FORMER_TOOL_SERVER_NAMES.flatMap((name) => [name, `${name}_connectors`, `${name}_phone`]),
]);

/** A server name from any text: lowercase letters, numbers, `_` and `-`, starting with a letter, at most 32. */
export function slugMcpName(raw: string): string {
  const slug = raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
  return /^[a-z]/.test(slug) ? slug : slug ? `mcp-${slug}`.slice(0, 32).replace(/-+$/, "") : "";
}

/** What Openpals names a server another tool calls `raw`; a name Openpals keeps for itself gets an mcp- prefix. */
export function importedMcpServerName(raw: string): string {
  const slug = slugMcpName(raw);
  return RESERVED_MCP_NAMES.has(slug) ? `mcp-${slug}`.slice(0, 32) : slug;
}
