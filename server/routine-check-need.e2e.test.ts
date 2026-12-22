import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { startFakeHttpMcp, type FakeHttpMcp } from "./testing/fake-http-mcp-server.ts";
import { launchRestartableServer, type RestartableServer } from "./testing/restartable-server.ts";

const MINUTE = 60_000;
const json = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

describe("automations that look with no AI first", () => {
  let server: RestartableServer;
  let linear: FakeHttpMcp, composio: FakeHttpMcp;
  let botId: string, threadId: string;
  const issues = [{ id: "i1", title: "Old bug" }];
  const api = async (method: string, path: string, body?: unknown, status = 200) => {
    const response = await fetch(`${server.url}${path}`, {
      method, headers: { "content-type": "application/json", origin: server.url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json() as any;
    expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBe(status);
    return value;
  };
  const turns = () => existsSync(`${server.planPath}.evidence.jsonl`)
    ? readFileSync(`${server.planPath}.evidence.jsonl`, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  const plan = (steps: unknown[]) => writeFileSync(server.planPath, JSON.stringify({ [botId]: { steps, reply: "Done." } }));
  const settled = async (before: number) => {
    await expect.poll(() => turns().length, { timeout: 30_000 }).toBe(before + 1);
    await expect.poll(async () => (await api("GET", "/api/bots?messages=0")).bots.find((bot: any) => bot.id === botId).busy, { timeout: 30_000 }).toBeFalsy();
    return turns().at(-1).evidence.filter((entry: any) => entry.step).map((entry: any) => entry.response.result.content[0].text as string) as string[];
  };
  const trigger = async (args: Record<string, unknown>) => {
    const before = turns().length;
    plan([{ tool: "trigger", arguments: args }]);
    await api("POST", `/api/bots/${botId}/messages`, { text: "Set that up.", threadId }, 202);
    return (await settled(before))[0]!;
  };
  const routines = async () => (await api("GET", "/api/routines")).routines as any[];
  const lastCard = async () => (await api("GET", `/api/threads/${threadId}/messages?limit=200`)).messages.findLast((message: any) => message.card?.routineRequest).card;
  const tested = (name: string) => expect.poll(async () => (await routines()).find((one) => one.name === name)?.scriptTest, { timeout: 30_000 });
  const schedule = { type: "interval", everyMinutes: 30 };

  beforeAll(async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    linear = await startFakeHttpMcp({ tools: [{ name: "list_issues" }, { name: "create_issue" }], callResult: () => json({ issues }) });
    composio = await startFakeHttpMcp({
      tools: [{ name: "COMPOSIO_MULTI_EXECUTE_TOOL", inputSchema: { type: "object", properties: { tools: { type: "array" } } } }],
      callResult: () => json({ successful: true, data: { results: [{ tool_slug: "GMAIL_FETCH_EMAILS", response: { successful: true, data: { messages: [{ messageId: "m1", subject: "Hello" }] } } }] } }),
    });
    server = await launchRestartableServer({ scripted: true });
    const { bot } = await api("POST", "/api/bots", { name: "Scout" }, 201);
    botId = bot.id; threadId = bot.activeTaskId ?? bot.threadId;
    await api("PATCH", `/api/bots/${botId}`, { approvalMode: "full" });
    for (const [name, url] of [["linear", linear.url], ["composio-personal", composio.url]] as const) {
      await api("POST", "/api/mcp/servers", { name, type: "http", url }, 201);
      await api("PATCH", `/api/mcp/servers/${name}`, { enabled: true });
      expect(await api("POST", `/api/mcp/servers/${name}/test`)).toMatchObject({ ok: true });
    }
  }, 120_000);

  afterAll(async () => {
    await server?.close();
    await linear?.close();
    await composio?.close();
    vi.restoreAllMocks();
  });

  it("refuses a bot's half-hourly automation with no check and tells it how to add one, then takes its reason", async () => {
    const said = await trigger({ action: "create", when: "schedule", name: "New issues", instructions: "Triage new issues.", schedule });
    expect(said).toContain("needs a check");
    expect(said).toContain("no_check_reason");
    expect(await routines()).toEqual([]);

    await trigger({ action: "create", when: "schedule", name: "Hourly post", instructions: "Write a post.", schedule, no_check_reason: "Every run writes a post." });
    expect(await routines()).toMatchObject([{ name: "Hourly post", noCheck: "Every run writes a post." }]);
    expect((await lastCard()).subtitle).toContain("Every run writes a post.");
  }, 90_000);

  it("checks an added server with no AI, waking the bot only with what is new", async () => {
    await trigger({ action: "create", when: "schedule", name: "New issues", instructions: "Triage new issues.", schedule,
      watch: { server: "linear", tool: "list_issues", args: { open: true }, op: "new_items", fields: ["title"] } });
    expect((await lastCard()).subtitle).toContain("list_issues from linear, reading only");
    await tested("New issues").toMatchObject({ ok: true });
    expect(linear.calls.at(-1)).toMatchObject({ name: "list_issues", arguments: { open: true } });

    const { id } = (await routines()).find((one) => one.name === "New issues");
    const check = async () => {
      const { run } = await api("POST", `/api/routines/${id}/run`, undefined, 201);
      await expect.poll(async () => (await api("GET", "/api/routines")).runs.find((one: any) => one.id === run.id)?.status, { timeout: 30_000 }).toBe("completed");
      return (await routines()).find((one) => one.id === id).scriptRun;
    };
    plan([]);
    const before = turns().length;
    expect(await check()).toMatchObject({ failures: 0, output: expect.stringContaining("First look: 1 items noted") });
    expect(turns()).toHaveLength(before);
    issues.unshift({ id: "i2", title: "New crash" });
    expect(await check()).toMatchObject({ outcome: "sent" });
    expect(JSON.stringify(turns().at(-1).prompt)).toContain("New crash");
  }, 90_000);

  it("reads Gmail through the Composio server the person added, and never writes through either", async () => {
    await trigger({ action: "create", when: "schedule", name: "New mail", instructions: "Answer new mail.", schedule,
      watch: { app: "gmail", tool: "GMAIL_FETCH_EMAILS", items: "messages", id: "messageId", op: "new_items" } });
    await tested("New mail").toMatchObject({ ok: true });
    expect(composio.calls.at(-1)).toMatchObject({ name: "COMPOSIO_MULTI_EXECUTE_TOOL", arguments: { tools: [{ tool_slug: "GMAIL_FETCH_EMAILS" }] } });

    const reads = [linear.calls.length, composio.calls.length];
    await trigger({ action: "create", when: "schedule", name: "Writer", instructions: "File a bug.", schedule, script: "await tools.mcp('linear', 'create_issue', { title: 'x' });" });
    await tested("Writer").toMatchObject({ ok: false, error: expect.stringContaining("only reads") });
    await trigger({ action: "create", when: "schedule", name: "Sender", instructions: "Send a mail.", schedule, script: "await tools.app('gmail', 'GMAIL_SEND_EMAIL', { to: 'a@example.test' });" });
    await tested("Sender").toMatchObject({ ok: false, error: expect.stringContaining("only reads") });
    expect([linear.calls.length, composio.calls.length]).toEqual(reads);
  }, 90_000);

  it("offers a check for an automation whose week found almost nothing, and a yes asks its bot", async () => {
    await server.stop();
    const file = join(server.dataDir, "routines.json");
    const saved = JSON.parse(readFileSync(file, "utf8"));
    const routine = saved.routines.find((one: any) => one.name === "Hourly post");
    saved.runs.push(...Array.from({ length: 12 }, (_, index) => {
      const at = Date.now() - (index + 1) * 60 * MINUTE;
      return { id: `idle-${index}`, routineId: routine.id, routineName: routine.name, target: "bot", botId, runOn: "maus", scheduledFor: at, createdAt: at, startedAt: at, finishedAt: at + MINUTE,
        status: "completed", manual: false, output: index < 10 ? "NOTHING NEW" : "Wrote one." };
    }));
    writeFileSync(file, JSON.stringify(saved));
    await server.start();
    expect((await routines()).find((one) => one.id === routine.id).idleRuns).toEqual({ quiet: 10, total: 12 });

    await api("POST", "/api/automation-ideas/review", {}, 202);
    await expect.poll(async () => (await api("GET", "/api/automation-ideas")).reviewing, { timeout: 60_000 }).toBe(false);
    const { ideas } = await api("GET", "/api/automation-ideas");
    expect(ideas).toMatchObject([{ kind: "check", routineId: routine.id, title: "Have “Hourly post” look first, with no AI", why: "It ran 12 times this week and 10 of them found nothing." }]);

    const before = turns().length;
    plan([{ tool: "trigger", arguments: { action: "update", trigger_id: routine.id, watch: { server: "linear", tool: "list_issues", op: "new_items" } } }]);
    await api("POST", `/api/automation-ideas/${ideas[0].id}`, { decision: "yes" });
    await settled(before);
    expect(JSON.stringify(turns().at(-1).prompt)).toContain("Give the automation “Hourly post” a check with no AI");
    const now = (await routines()).find((one) => one.id === routine.id);
    expect(now.script.uses).toEqual(["mcp:linear:list_issues"]);
    expect(now).not.toHaveProperty("noCheck");
    expect(now).not.toHaveProperty("idleRuns");
    expect((await api("GET", "/api/automation-ideas")).ideas).toEqual([]);
  }, 120_000);
});
