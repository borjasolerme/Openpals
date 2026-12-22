import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

import { createComputerSharing } from "../electron/computer-sharing.mjs";
import { launchVerificationServer, runControlOpenpals } from "../scripts/control-openpals.ts";
import { COMPUTER_HANDED_OVER } from "./host/idle-handover.ts";

const FAKE_DRIVER = `
const send = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") return send(m.id, { serverInfo: { name: "cua-driver", version: "0.45.4" } });
  if (m.method === "tools/list") return send(m.id, { tools: [{ name: "list_apps", description: "Apps", inputSchema: { type: "object", properties: {} } }] });
  if (m.method === "tools/call") return send(m.id, { content: [{ type: "text", text: "apps: Finder" }] });
});`;

const cleanups: Array<() => unknown> = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

it("gives a lent computer to the turn that waits for it while its holder is busy elsewhere, and tells the holder to look again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "openpals-lent-handover-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  const fixture = await launchVerificationServer({ ...process.env, OPENPALS_COMPUTER_IDLE_HANDOVER_MS: "1500" }, undefined, undefined, undefined, { scripted: true });
  cleanups.push(() => fixture.close());
  const { url, dataDir } = fixture.info;
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${url}${path}`, { method, headers: { "content-type": "application/json", origin: url }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const value = await response.json() as any;
    expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBeLessThan(300);
    return value;
  };
  const driver = join(dir, "driver.cjs");
  writeFileSync(driver, FAKE_DRIVER);
  const desktop = createComputerSharing({
    file: join(dir, "sharing.json"), fetch: globalThis.fetch, computerName: () => "Mac mini", platform: "darwin", retryMs: [20],
    cuaConnection: async () => ({ mcpCommand: process.execPath, mcpArgs: [driver], mcpEnv: {} }), lentBrowser: null,
  });
  cleanups.push(() => desktop.close());
  await desktop.addTarget({ origin: url, code: (await api("POST", "/api/auth/pairing", { scopes: ["lend"] })).code }, { serverName: "Fixture" });
  const lent = async () => (await api("GET", "/api/work-computers")).computers.find((computer: any) => computer.online)?.id as string | undefined;
  await expect.poll(lent, { timeout: 10_000 }).toBeTruthy();
  const lentComputerId = await lent();

  const bots = [];
  for (const name of ["Holder", "Waiter"]) {
    const { bot } = await runControlOpenpals(["new-bot", "--name", name, "--url", url]) as any;
    await api("PATCH", `/api/bots/${bot.id}`, { computer: "cloud", cloudBackend: "lent", lentComputerId });
    bots.push(bot);
  }
  const [holder, waiter] = bots;
  const look = { server: "computer", tool: "list_apps", arguments: {} };
  const plan = join(dataDir, "room-plan.json");
  writeFileSync(plan, JSON.stringify({
    [holder.id]: { script: [{ key: "holder", match: ["Hold it"], reply: "Held.", steps: [look, { ...look, delayMs: 9_000, expectError: true }, look] }] },
    [waiter.id]: { script: [{ key: "waiter", match: ["Use it"], reply: "Used.", steps: [look] }] },
  }));
  const replied = (bot: any, text: string) => expect.poll(async () =>
    (await api("GET", `/api/threads/${bot.activeTaskId}/messages?limit=50`)).messages.some((message: any) => message.role === "bot" && message.text === text), { timeout: 30_000 }).toBe(true);
  const messages = async (bot: any) => (await api("GET", `/api/threads/${bot.activeTaskId}/messages?limit=50`)).messages as any[];
  await api("POST", `/api/bots/${holder.id}/messages`, { text: "Hold it", threadId: holder.activeTaskId });
  await new Promise((resolve) => setTimeout(resolve, 2_500));
  await api("POST", `/api/bots/${waiter.id}/messages`, { text: "Use it", threadId: waiter.activeTaskId });
  await replied(waiter, "Used.");
  expect((await messages(holder)).some((message) => message.text === "Held."), "the holder's turn is still running").toBe(false);
  await replied(holder, "Held.");
  const turn = readFileSync(`${plan}.evidence.jsonl`, "utf8").trim().split("\n").map((line) => JSON.parse(line)).find((entry) => entry.planKey === "holder");
  expect(JSON.stringify(turn)).toContain(COMPUTER_HANDED_OVER);
}, 90_000);
