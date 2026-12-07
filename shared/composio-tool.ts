/** The MCP server Openpals mounts for a person's connected apps. */
export const COMPOSIO_SERVER = "composio";

export const COMPOSIO_MULTI_EXECUTE_TOOL = "COMPOSIO_MULTI_EXECUTE_TOOL";

/** Composio's session tools that find, describe or connect app tools without running one. */
export const COMPOSIO_LOOKUP_TOOLS: ReadonlySet<string> = new Set([
  "COMPOSIO_SEARCH_TOOLS",
  "COMPOSIO_GET_TOOL_SCHEMAS",
  "COMPOSIO_MANAGE_CONNECTIONS",
  "COMPOSIO_WAIT_FOR_CONNECTIONS",
  "COMPOSIO_CHECK_ACTIVE_CONNECTION",
  "COMPOSIO_INITIATE_CONNECTION",
]);

/** Composio names its own session tools (multi-execute, search, workbench, connections) COMPOSIO_…, whichever
 * server a person mounted them under. */
const SESSION_TOOL = /^COMPOSIO_[A-Z0-9_]+$/;

/** Is this tool of this MCP server a Composio call: any tool on Openpals's own mount, or one of Composio's session
 * tools on a server a person added under another name. */
export function isComposioTool(server: string | undefined, tool: string): boolean {
  return server?.toLowerCase() === COMPOSIO_SERVER || SESSION_TOOL.test(tool);
}
