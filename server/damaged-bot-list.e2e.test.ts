import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

import { runControlOpenpals } from "../scripts/control-openpals.ts";
import { launchRestartableServer } from "./testing/restartable-server.ts";

it("starts with a damaged bot list without saving over it or removing anything, and has every bot back once it is repaired", async () => {
  const server = await launchRestartableServer();
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${server.url}${path}`, {
      method, headers: { "content-type": "application/json", origin: server.url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() as any };
  };
  const botIds = async () => ((await call("GET", "/api/bots")).body.bots as Array<{ id: string }>).map((bot) => bot.id);
  try {
    const scout = ((await runControlOpenpals(["new-bot", "--name", "Scout", "--url", server.url])) as { bot: { id: string } }).bot.id;
    const { routine } = (await call("POST", "/api/routines", { name: "Summary", prompt: "Reply with one line.", botId: scout, schedule: { type: "interval", everyMinutes: 60, anchorAt: Date.now() + 3_600_000 } })).body;
    expect((await call("PATCH", "/api/config", { browserProfiles: [{ id: "work", name: "Work" }] })).status).toBe(200);
    await server.stop();

    const botsFile = join(server.dataDir, "bots.json");
    const whole = readFileSync(botsFile, "utf8");
    const damaged = whole.slice(0, -20);
    writeFileSync(botsFile, damaged);
    await server.start();
    expect(await botIds()).toEqual([]);
    expect((await call("POST", "/api/bots", { name: "New" })).status).toBeGreaterThanOrEqual(500);
    expect(await call("PATCH", "/api/config", { browserProfiles: [] })).toMatchObject({ status: 409, body: { error: expect.stringContaining("bot list could not be read") } });
    expect((await call("GET", "/api/routines")).body.routines.map((entry: { id: string }) => entry.id)).toContain(routine.id);
    await server.stop();
    expect(readFileSync(botsFile, "utf8")).toBe(damaged);

    writeFileSync(botsFile, whole);
    await server.start();
    expect(await botIds()).toContain(scout);
  } finally {
    await server.close();
  }
}, 120_000);
