import { describe, expect, it } from "vitest";
import { traceToolLook } from "./usage-trace.ts";

describe("how a tool call looks in a trace", () => {
  it("draws Composio calls as an app, whatever a person named the server", () => {
    expect(traceToolLook("mcp__composio__GMAIL_SEND_EMAIL")).toEqual({ icon: "app", app: "gmail" });
    expect(traceToolLook("mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL")).toEqual({ icon: "app" });
    expect(traceToolLook("mcp__composio-personal__COMPOSIO_MULTI_EXECUTE_TOOL")).toEqual({ icon: "app" });
    expect(traceToolLook("COMPOSIO_SEARCH_TOOLS")).toEqual({ icon: "app" });
    expect(traceToolLook("mcp__composio__list_things")).toEqual({ icon: "app" });
  });

  it("draws another MCP server's tools under its name", () => {
    expect(traceToolLook("mcp__composio-personal__list_things")).toEqual({ icon: "mcp", server: "composio-personal" });
  });
});
