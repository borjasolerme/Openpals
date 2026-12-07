import { describe, expect, it } from "vitest";
import { isComposioTool } from "./composio-tool.ts";

describe("whether a tool call is Composio's", () => {
  it("takes every tool on Openpals's own mount", () => {
    expect(isComposioTool("composio", "GMAIL_SEND_EMAIL")).toBe(true);
    expect(isComposioTool("composio", "list_things")).toBe(true);
  });

  it("takes Composio's session tools on a server of any name, or none", () => {
    expect(isComposioTool("composio-personal", "COMPOSIO_MULTI_EXECUTE_TOOL")).toBe(true);
    expect(isComposioTool("work", "COMPOSIO_SEARCH_TOOLS")).toBe(true);
    expect(isComposioTool(undefined, "COMPOSIO_REMOTE_WORKBENCH")).toBe(true);
  });

  it("leaves other servers' tools alone, app-shaped names included", () => {
    expect(isComposioTool("composio-personal", "GMAIL_SEND_EMAIL")).toBe(false);
    expect(isComposioTool("notion", "notion-create-pages")).toBe(false);
    expect(isComposioTool("work", "composio_search")).toBe(false);
  });
});
