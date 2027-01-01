export interface ConnectorCardData {
  /** What the card connects: a Composio app (absent or "composio"), a sign-in to an MCP server ("mcp"), or the computer
   * the person is on ("computer"). */
  source?: "composio" | "mcp" | "computer";
  /** With source "computer": the task needs a drive or folder there, which the person picks on the card. */
  files?: boolean;
  /** With source "computer": the lent computer the person gave, once connected. */
  computerId?: string;
  /** Composio toolkit slug, the MCP server's name, or "computer". It is validated server-side before every action. */
  slug: string;
  label: string;
  description: string;
  status: "required" | "authorizing" | "connected" | "failed";
  /** Cards created by one agent request resume together after all connect. */
  resumeKey: string;
  /** Account alias supplied by the agent when adding a second account. */
  alias?: string;
  error?: string;
  dismissed?: boolean;
  /** A newer card for the same request replaced this one: it is hidden as `dismissed` is, and nothing waits on it. */
  superseded?: boolean;
  resumed?: boolean;
  /** Stop ended the turn this card paused: it offers no action, and a
   * connection made afterwards is kept but continues nothing. */
  stopped?: boolean;
}
