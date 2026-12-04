import { describe, expect, it } from "vitest";

import { appsFromCreator, type AppGrants } from "./inherited-apps.ts";

const ADA = "ada@acme.test";
const OFF = { composio: false, connectorTools: {}, mcpServers: [] };
const creator = {
  visibility: { people: [ADA] },
  composio: true, connectorTools: { gmail: { tools: ["GMAIL_FETCH_EMAILS"] } }, connectorScopes: { apps: { gmail: "read" as const } }, mcpServers: ["notes"],
};
const grants = ({ composio, connectorTools, connectorScopes, mcpServers }: AppGrants) => ({ composio, connectorTools, connectorScopes, mcpServers });

describe("the connected apps a bot another bot creates starts with", () => {
  it("are the creator's own, level for level", () => {
    expect(appsFromCreator(creator, { visibility: { people: [ADA] } })).toEqual(grants(creator));
    expect(appsFromCreator({ connectorScopes: { apps: { slack: "read" } } }, {})).toEqual({ connectorScopes: { apps: { slack: "read" } } });
    expect(appsFromCreator({}, {}), "a creator on every app makes a bot on every app").toEqual({});
  });

  it("go only to a bot exactly the creator's people see", () => {
    expect(appsFromCreator(creator, {}), "everyone").toEqual(OFF);
    expect(appsFromCreator(creator, { visibility: "admins" })).toEqual(OFF);
    expect(appsFromCreator(creator, { visibility: { people: [ADA, "cleo@acme.test"] } })).toEqual(OFF);
    expect(appsFromCreator({ ...creator, visibility: "everyone" }, {})).toEqual(grants(creator));
  });
});
