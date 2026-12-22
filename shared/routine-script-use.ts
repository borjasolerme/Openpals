/** How a routine script's `uses` names one tool of an MCP server the person added. */
export const serverUse = (server: string, tool: string): string => `mcp:${server}:${tool}`;

export function serverUseParts(use: string): { server: string; tool: string } {
  const [, server = "", ...tool] = use.split(":");
  return { server, tool: tool.join(":") };
}
