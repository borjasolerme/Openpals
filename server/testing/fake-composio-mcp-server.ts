// A person's own Composio MCP server, as Composio's hosted one answers: one multi-execute tool that runs Gmail slugs.
// FAKE_COMPOSIO_LOG: each Gmail slug it ran, one JSON line apiece, shared by every process started from it.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const log = process.env.FAKE_COMPOSIO_LOG ?? "";
const ran = (): Array<{ slug: string }> => log && existsSync(log)
  ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];

function run(slug: string, args: Record<string, unknown>): Record<string, unknown> {
  const made = ran().filter((one) => one.slug === "GMAIL_CREATE_EMAIL_DRAFT").length;
  if (log) appendFileSync(log, `${JSON.stringify({ slug, args })}\n`);
  if (slug === "GMAIL_CREATE_EMAIL_DRAFT") return { successful: true, data: { id: `r-own-${made + 1}`, message: { id: "m-1", threadId: "t-own" } } };
  if (["GMAIL_UPDATE_DRAFT", "GMAIL_SEND_DRAFT", "GMAIL_DELETE_DRAFT"].includes(slug)) return { successful: true, data: { id: args.draft_id } };
  if (slug === "GMAIL_FETCH_MESSAGE_BY_THREAD_ID") {
    const email = (text: string, day: number, labelIds: string[]) => ({ sender: "Ada Example <ada@example.com>", messageText: text, messageTimestamp: `2026-12-0${day}T09:00:00Z`, labelIds });
    return { successful: true, data: { threadId: args.thread_id, messages: [email("Can we meet on Friday?", 2, ["INBOX"]), email("Friday works.", 3, ["DRAFT"]), email("Hello.", 1, ["INBOX"])] } };
  }
  return { successful: false, error: `${slug} is not in this fake` };
}

const answer = (id: unknown, result: unknown) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);

createInterface({ input: process.stdin }).on("line", (line) => {
  const frame = JSON.parse(line) as { id?: unknown; method?: string; params?: { name?: string; arguments?: { tools?: Array<{ tool_slug: string; arguments?: Record<string, unknown> }> } } };
  if (frame.method === "initialize") {
    answer(frame.id, { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake-composio", version: "1" } });
  } else if (frame.method === "tools/list") {
    answer(frame.id, { tools: [{ name: "COMPOSIO_MULTI_EXECUTE_TOOL", description: "Run app tools", inputSchema: { type: "object", properties: { tools: { type: "array" } } } }] });
  } else if (frame.method === "tools/call") {
    const results = (frame.params?.arguments?.tools ?? []).map((tool) => ({ tool_slug: tool.tool_slug, response: run(tool.tool_slug, tool.arguments ?? {}) }));
    answer(frame.id, { content: [{ type: "text", text: JSON.stringify({ successful: true, data: { results } }) }] });
  } else if (frame.id !== undefined) {
    answer(frame.id, {});
  }
});
