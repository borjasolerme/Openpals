import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { launchVerificationServer, runControlOpenpals } from "../scripts/control-openpals.ts";
import { openSse } from "./testing/sse.ts";

async function launch() {
  const fixture = await launchVerificationServer(process.env);
  const { url, dataDir } = fixture.info;
  const api = async (method: string, path: string, body?: unknown, expectedStatus = 200) => {
    const response = await fetch(url + path, {
      method,
      headers: { "content-type": "application/json", origin: url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json() as any;
    expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBe(expectedStatus);
    return value;
  };
  const control = (args: string[]) => runControlOpenpals([...args, "--url", url]) as Promise<any>;
  const messages = async (threadId: string) => (await api("GET", `/api/threads/${threadId}/messages?limit=100`)).messages as any[];
  const botsNow = async () => (await api("GET", "/api/bots")).bots as any[];
  const planFile = join(dataDir, "cli-plan.json");
  const plan = (threadId: string, entry: Record<string, unknown>) => {
    const current = existsSync(planFile) ? JSON.parse(readFileSync(planFile, "utf8")) : {};
    current[threadId] = entry;
    writeFileSync(planFile, JSON.stringify(current));
  };
  const useCli = async () => {
    const wrapper = join(dataDir, "escalation-cli.mjs");
    writeFileSync(wrapper, [
      "#!/usr/bin/env node",
      'import { existsSync, readFileSync } from "node:fs";',
      'import { join } from "node:path";',
      'const at = process.argv.indexOf("--mcp-config");',
      'const thread = at < 0 ? "probe" : JSON.parse(readFileSync(process.argv[at + 1], "utf8")).mcpServers?.agents?.env?.OPENPALS_THREAD_ID ?? "probe";',
      `const own = existsSync(${JSON.stringify(planFile)}) ? JSON.parse(readFileSync(${JSON.stringify(planFile)}, "utf8"))[thread] : undefined;`,
      "if (own?.replies) process.env.FAKE_CLAUDE_REPLIES = JSON.stringify(own.replies);",
      "if (own?.tools) process.env.FAKE_CLAUDE_TOOL_CALLS = JSON.stringify(own.tools);",
      "if (own?.mode) process.env.FAKE_CLAUDE_MODE = own.mode;",
      `process.env.FAKE_CLAUDE_DUMP = join(${JSON.stringify(dataDir)}, thread + ".json");`,
      `await import(${JSON.stringify(pathToFileURL(join(process.cwd(), "server/testing/fake-claude-cli.ts")).href)});`,
    ].join("\n"), { mode: 0o700 });
    await api("PATCH", "/api/instances/claude", { cli: wrapper });
  };
  await api("PATCH", "/api/config", { features: { chiefEscalations: true } });
  const turnEnded = (botId: string, threadId: string) => expect.poll(async () =>
    (await botsNow()).find((b) => b.id === botId)?.tasks?.find((t: any) => t.threadId === threadId)?.busy, { timeout: 30_000 }).toBe(false);
  const pushes = async () => {
    const stream = await openSse(`${url}/api/events`, { origin: url });
    return {
      stream,
      /** A unique bot patch is an SSE ordering barrier: once seen, every earlier push has been too. */
      sent: async (botId: string) => {
        const name = `Barrier ${randomUUID().slice(0, 8)}`;
        await api("PATCH", `/api/bots/${botId}`, { name });
        await stream.until((frame) => frame.kind === "bot" && frame.bot?.name === name, 10_000);
        return stream.frames.filter((frame) => frame.kind === "notify").map((frame) => frame.notification);
      },
    };
  };
  const noEscalationsThread = async () => {
    for (const bot of await botsNow()) expect(bot.tasks?.some((t: any) => t.title === "Team escalations"), bot.name).toBeFalsy();
  };
  return { url, dataDir, api, control, messages, botsNow, plan, useCli, turnEnded, pushes, noEscalationsThread, close: () => fixture.close() };
}

const escalations = (sent: any[], botId: string) => sent.filter((n) => n?.kind === "incident" && n.botId === botId && String(n.body ?? "").startsWith("Escalation: "));

it("leaves a pending peer-comm approval card to the card's own notice, and opens no escalations thread", async () => {
  const { api, control, messages, plan, useCli, turnEnded, pushes, noEscalationsThread, close } = await launch();
  try {
    const ada = (await control(["new-bot", "--name", "Ada"])).bot;
    await api("PATCH", `/api/bots/${ada.id}`, { approvePeerComms: true, approvalMode: "ask" });
    const hedge = (await control(["new-bot", "--name", "Hedge"])).bot;
    await useCli();
    plan(ada.activeTaskId, {
      tools: [{ name: "coordinate_bots", server: "agents", input: { bot_ids: [hedge.id], message: "Hedge, a quick one before I file the memo.", consult: true } }],
      replies: ["I asked Hedge and will wait for the person's say-so."],
    });
    const watch = await pushes();
    try {
      await control(["send", "--bot", ada.id, "--text", "File the memo after checking with Hedge."]);
      await expect.poll(async () => (await messages(ada.activeTaskId)).some((m) => m.kind === "options" && m.card?.requestId), { timeout: 20_000 }).toBe(true);
      expect(escalations(await watch.sent(ada.id), ada.id)).toEqual([]);
    } finally {
      watch.stream.close();
    }
    await noEscalationsThread();

    await api("POST", `/api/bots/${ada.id}/respond`, { requestId: (await messages(ada.activeTaskId)).find((m) => m.kind === "options")?.card?.requestId, behavior: "deny" });
    await turnEnded(ada.id, ada.activeTaskId);
    expect((await messages(hedge.activeTaskId)).filter((m) => m.role === "user")).toEqual([]);
  } finally {
    await close();
  }
}, 150_000);

it("tells the person when a bot's turn ends needing input", async () => {
  const { control, plan, useCli, turnEnded, pushes, noEscalationsThread, close } = await launch();
  try {
    const mira = (await control(["new-bot", "--name", "Mira"])).bot;
    await useCli();
    plan(mira.activeTaskId, { replies: ["Half done.\nNEEDS INPUT: which repository should I tag?"] });
    const watch = await pushes();
    try {
      await control(["send", "--bot", mira.id, "--text", "Tag the release."]);
      await turnEnded(mira.id, mira.activeTaskId);
      const told = escalations(await watch.sent(mira.id), mira.id);
      expect(told).toEqual([expect.objectContaining({ threadId: mira.activeTaskId })]);
      expect(told[0].body).toMatch(/Escalation: Mira's work .*turn ended on a question the person has not answered/);
    } finally {
      watch.stream.close();
    }
    await noEscalationsThread();
  } finally {
    await close();
  }
}, 150_000);

it("tells the person of a gate a bot raised itself", async () => {
  const { control, plan, useCli, turnEnded, pushes, noEscalationsThread, close } = await launch();
  try {
    const mira = (await control(["new-bot", "--name", "Mira"])).bot;
    await useCli();
    plan(mira.activeTaskId, {
      tools: [{ name: "raise_escalation", server: "agents", input: { reason: "The deploy needs the production key only the person can unlock." } }],
      replies: ["I flagged the gate and stopped."],
    });
    const watch = await pushes();
    try {
      await control(["send", "--bot", mira.id, "--text", "Ship the deploy."]);
      await turnEnded(mira.id, mira.activeTaskId);
      const told = escalations(await watch.sent(mira.id), mira.id);
      expect(told).toHaveLength(1);
      expect(told[0].body).toMatch(/Escalation: Mira's work .*it raised this flag itself/);
    } finally {
      watch.stream.close();
    }
    await noEscalationsThread();
  } finally {
    await close();
  }
}, 150_000);
