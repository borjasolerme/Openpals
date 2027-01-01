import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { launchVerificationServer } from "../scripts/control-openpals.ts";
import { removeTempDir } from "./testing/cleanup.ts";

const FAKE_COMPOSIO = fileURLToPath(new URL("./testing/fake-composio-mcp-server.ts", import.meta.url));

it("shows a Gmail draft a bot wrote through the person's own Composio MCP server as a card, and presses it there", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "openpals-own-mcp-drafts-"));
  const gate = join(scratch, "finish");
  const ranLog = join(scratch, "ran.jsonl");
  const fixture = await launchVerificationServer({ FAKE_CLAUDE_MODE: "slow", FAKE_CLAUDE_SLOW_FINISH_GATE: gate, FAKE_CLAUDE_VERSION: "2.1.270" });
  const evidence: unknown[] = [];
  let engineSide: ChildProcessWithoutNullStreams | undefined;
  const api = async (method: string, path: string, body?: unknown, expected = 200, token?: string) => {
    const response = await fetch(fixture.info.url + path, {
      method, headers: { "content-type": "application/json", origin: fixture.info.url, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const result = await response.json() as any;
    evidence.push({ method, path, status: response.status, result });
    expect(response.status, JSON.stringify(result).slice(0, 400)).toBe(expected);
    return result;
  };
  const dump = () => JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8"));
  const ran = () => existsSync(ranLog) ? readFileSync(ranLog, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  try {
    await api("POST", "/api/mcp/servers", { name: "composio-personal", command: process.execPath, args: ["--experimental-strip-types", "--no-warnings", FAKE_COMPOSIO], env: { FAKE_COMPOSIO_LOG: ranLog } }, 201);
    await api("PATCH", "/api/mcp/servers/composio-personal", { enabled: true });
    expect(await api("POST", "/api/mcp/servers/composio-personal/test")).toMatchObject({ ok: true });
    const catalog = JSON.parse(readFileSync(join(fixture.info.dataDir, "mcp-app-catalog.json"), "utf8"));
    expect(catalog.servers["composio-personal"]).toMatchObject({ apps: false, cards: true });

    const bot = (await api("POST", "/api/bots", { name: "Scout" }, 201)).bot;
    await api("POST", `/api/bots/${bot.id}/messages`, { threadId: bot.threadId, text: "Draft an email to Ada", sendId: "own-mcp-drafts-send-0001" }, 202);
    let mounts: any;
    await expect.poll(() => {
      try { mounts = dump().mcpConfig.mcpServers; } catch { return false; }
      return Boolean(mounts?.agents && mounts?.["composio-personal"]);
    }, { timeout: 15_000 }).toBe(true);
    const own = mounts["composio-personal"];
    const token: string = mounts.agents.env.OPENPALS_COMMS_TOKEN;
    expect(own.args[0]).toContain("mcp-gate");
    expect(JSON.parse(own.env.OPENPALS_GATE_APPS)).toEqual({ server: "composio-personal", harnessUrl: fixture.info.url, token, apps: false, extension: false });

    engineSide = spawn(own.command, ["--experimental-strip-types", "--no-warnings", ...own.args], { stdio: "pipe", env: { ...process.env, ...own.env } });
    const lines = createInterface({ input: engineSide.stdout })[Symbol.asyncIterator]();
    const ask = async (id: number, method: string, params?: unknown) => {
      engineSide!.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) })}\n`);
      return JSON.parse((await lines.next()).value as string);
    };
    await ask(1, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "claude-code", version: "2.1.270" } });
    await ask(2, "tools/list");
    const draft = (subject: string) => ({ tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: { recipient_email: "Ada Example <ada@example.com>", subject, body: "What did you do today?" } });
    const made = await ask(3, "tools/call", { name: "COMPOSIO_MULTI_EXECUTE_TOOL", arguments: { tools: [draft("Today")] } });
    expect(made.result.content[0].text).toContain("r-own-1");

    const transcript = async (): Promise<any[]> => (await api("GET", `/api/threads/${bot.threadId}/messages`)).messages;
    const cards = async () => (await transcript()).filter((message) => message.kind === "draft");
    await expect.poll(async () => (await cards()).length, { timeout: 15_000 }).toBe(1);
    const [card] = await cards();
    expect(card.emailDraft).toMatchObject({ draftId: "r-own-1", server: "composio-personal", to: ["Ada Example <ada@example.com>"], subject: "Today", state: "open" });

    const edits = { to: ["ada@example.com"], cc: ["bo@example.com"], subject: "Today", body: "What did you do today?" };
    const sent = await api("POST", `/api/threads/${bot.threadId}/messages/${card.id}/draft`, { action: "send", edits });
    expect(sent.emailDraft).toMatchObject({ state: "sent", cc: ["bo@example.com"], server: "composio-personal" });
    expect(ran().map((one) => [one.slug, one.args.draft_id ?? null])).toEqual([
      ["GMAIL_CREATE_EMAIL_DRAFT", null], ["GMAIL_UPDATE_DRAFT", "r-own-1"], ["GMAIL_SEND_DRAFT", "r-own-1"],
    ]);

    await ask(4, "tools/call", { name: "COMPOSIO_MULTI_EXECUTE_TOOL", arguments: { tools: [draft("Later")] } });
    await expect.poll(async () => (await cards()).length, { timeout: 15_000 }).toBe(2);
    const second = (await cards())[1];
    expect((await api("POST", `/api/threads/${bot.threadId}/messages/${second.id}/draft`, { action: "discard" })).emailDraft).toMatchObject({ state: "discarded" });
    expect(ran().at(-1)).toMatchObject({ slug: "GMAIL_DELETE_DRAFT", args: { draft_id: "r-own-2" } });

    const forged = { tool: "connector_call", server: "someone-else", call: { name: "COMPOSIO_MULTI_EXECUTE_TOOL", arguments: { tools: [draft("x")] } }, result: made.result };
    await api("POST", "/api/internal/options-card", forged, 404, token);
    await api("POST", "/api/internal/options-card", { ...forged, server: "composio-personal" }, 401, "not-a-capability");
    expect(await cards()).toHaveLength(2);

    await api("GET", `/api/threads/${bot.threadId}/messages/${second.id}/draft/answers`, undefined, 404);
    const reply = { tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: { ...draft("Friday").arguments, thread_id: "t-asked" } };
    await ask(5, "tools/call", { name: "COMPOSIO_MULTI_EXECUTE_TOOL", arguments: { tools: [reply] } });
    await expect.poll(async () => (await cards()).length, { timeout: 15_000 }).toBe(3);
    const third = (await cards())[2];
    expect(third.emailDraft).toMatchObject({ reply: true, gmailThreadId: "t-asked" });
    expect(await api("GET", `/api/threads/${bot.threadId}/messages/${third.id}/draft/answers`))
      .toEqual({ email: { from: "Ada Example <ada@example.com>", at: Date.parse("2026-12-02T09:00:00Z"), text: "Can we meet on Friday?" } });
    expect(ran().at(-1)).toMatchObject({ slug: "GMAIL_FETCH_MESSAGE_BY_THREAD_ID", args: { thread_id: "t-asked" } });

    writeFileSync(gate, "finish");
    await expect.poll(async () => (await api("GET", "/api/bots?messages=0")).bots.find((candidate: any) => candidate.id === bot.id).busy, { timeout: 15_000 }).toBe(false);
  } finally {
    if (engineSide && engineSide.exitCode === null) { const closed = once(engineSide, "close"); engineSide.kill(); await closed; }
    const evidencePath = `${fixture.info.logPath}.own-mcp-drafts.json`;
    writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
    console.info(JSON.stringify({ evidencePath, logPath: fixture.info.logPath }));
    await fixture.close();
    await removeTempDir(scratch);
  }
}, 120_000);
