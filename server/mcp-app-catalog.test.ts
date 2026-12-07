import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { McpAppCatalog, mcpServerConfigHash } from "./mcp-app-catalog.ts";

describe("McpAppCatalog", () => {
  const server = { type: "http", url: "https://connect.composio.dev/mcp" };

  it("counts an entry an older Openpals wrote, with no word on card tools, as stale so it is read again", () => {
    const file = join(mkdtempSync(join(tmpdir(), "openpals-app-catalog-")), "mcp-app-catalog.json");
    const entry = { apps: false, uiExtension: "unknown", tools: {}, at: 1_000, hash: mcpServerConfigHash(server) };
    writeFileSync(file, JSON.stringify({ v: 1, servers: { "composio-personal": entry } }));
    const catalog = new McpAppCatalog(file, { now: () => 2_000 });
    expect(catalog.get("composio-personal", server)).toMatchObject({ apps: false });
    expect(catalog.stale("composio-personal", server)).toBe(true);
    catalog.recordList("composio-personal", server, [{ name: "COMPOSIO_MULTI_EXECUTE_TOOL" }]);
    expect(catalog.get("composio-personal", server)).toMatchObject({ apps: false, cards: true });
    expect(new McpAppCatalog(file, { now: () => 3_000 }).stale("composio-personal", server)).toBe(false);
  });
});
