import { appToolCall } from "./connector-app-tools.ts";

/** Composio's own tool that runs another tool; its arguments carry the slug that really runs. */
export const MULTI_EXECUTE = "COMPOSIO_MULTI_EXECUTE_TOOL";

/** The MCP frame one app call sends to the connectors gate, and the slug that runs: a plain app tool keeps its dotted
 * name (gmail.search_emails); a Composio slug always goes through multi-execute. */
export function appFrame(tool: string, args: Record<string, unknown>, account: string | undefined, id: number): { slug: string; frame: Record<string, unknown> } {
  const plain = tool.includes(".") ? appToolCall(tool, { ...args, ...(account ? { account } : {}) }) : null;
  if (plain) return { slug: plain.slug, frame: plain.frame(id) };
  return {
    slug: tool,
    frame: { jsonrpc: "2.0", id, method: "tools/call", params: { name: MULTI_EXECUTE, arguments: { tools: [{ tool_slug: tool, arguments: args, ...(account ? { account } : {}) }] } } },
  };
}
