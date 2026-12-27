import { mkdirSync, rmSync } from "node:fs";
import { afterEach, beforeEach, expect, it } from "vitest";
import { DATA_DIR } from "./config.ts";
import { attentionLater, attentionNow, closeMessageDb, closeMessageSearch, insertMessage } from "./message-db.ts";

beforeEach(async () => {
  await closeMessageSearch();
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
});
afterEach(async () => { await closeMessageSearch(); closeMessageDb(); });

const call = (id: string, at: number, name: string, ok: boolean, input?: string) =>
  insertMessage("a", { id, at, role: "bot", kind: "activity", tool: { name, ok, ...(input ? { input } : {}) } });

it("an app works again only once a later call of its own succeeded, however the call was made", async () => {
  call("gmail-before", 5, "mcp__composio__GMAIL_FETCH_EMAILS", true);
  call("slack-after", 30, "COMPOSIO_MULTI_EXECUTE_TOOL", true, JSON.stringify({ tools: [{ tool_slug: "SLACK_SEND_MESSAGE", arguments: {} }] }));
  call("notion-failed-again", 40, "mcp__composio__NOTION_CREATE_PAGE", false);
  call("drive-same-moment", 20, "mcp__claude_ai_Google_Drive__search_files", true);
  const broken = [{ app: "GMAIL", at: 10 }, { app: "SLACK", at: 10 }, { app: "NOTION", at: 10 }, { app: "GOOGLEDRIVE", at: 20 }];
  expect(attentionNow.mended(broken)).toEqual(["SLACK"]);
  expect(attentionNow.mended([{ app: "GOOGLEDRIVE", at: 19 }, { app: "GMAIL", at: 4 }]).sort()).toEqual(["GMAIL", "GOOGLEDRIVE"]);
  expect(await attentionLater.mended(broken)).toEqual(["SLACK"]);
  expect(await attentionLater.mended([])).toEqual([]);
});

it("reads the same rows off the server's thread, including one saved a moment ago", async () => {
  call("failed", 10, "mcp__composio__GMAIL_FETCH_EMAILS", false);
  expect(await attentionLater.rows(0)).toEqual(attentionNow.rows(0));
  const running = attentionLater.rows(0);
  call("failed-later", 11, "mcp__composio__GMAIL_FETCH_EMAILS", false);
  expect((await attentionLater.rows(0)).map((row) => row.id)).toEqual(["failed", "failed-later"]);
  await running;
});

it("a question is answered by the person's own later line, not by a bot's or the API's", async () => {
  const line = (id: string, threadId: string, at: number, extra: object) => insertMessage(threadId, { id, at, role: "user", kind: "text", text: "ok", ...extra });
  line("own", "person", 20, { sendId: "s1" });
  line("peer", "peer", 20, { sendId: "s2", peerAsk: { botId: "b", name: "Atlas" } });
  line("early", "early", 5, { sendId: "s3" });
  expect(await attentionLater.answered(["person", "peer", "early"].map((threadId) => ({ threadId, at: 10 })))).toEqual(["person"]);
});
