import { expect, it } from "vitest";

import { runControlOpenpals } from "../scripts/control-openpals.ts";
import { launchRestartableServer } from "./testing/restartable-server.ts";

// An automation that starts on a connected app's event, on a real server with no Composio key: it saves with no next run,
// says it needs a key, never reaches the calendar's schedule, still runs by hand, and survives a restart.
it("saves an app-event automation, explains a missing Composio key, runs it by hand and keeps it across a restart", async () => {
  const server = await launchRestartableServer();
  const api = async (method: string, path: string, body?: unknown, status = 200) => {
    const response = await fetch(`${server.url}${path}`, {
      method, headers: { "content-type": "application/json", origin: server.url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json() as any;
    expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBe(status);
    return value;
  };
  try {
    const botId = ((await runControlOpenpals(["new-bot", "--name", "Scout", "--url", server.url])) as { bot: { id: string } }).bot.id;
    const schedule = { type: "app_event", toolkit: "github", trigger: "github_pull_request_event", eventName: "Pull request event", config: { owner: "acme", repo: "web", empty: "" } };
    const { routine } = await api("POST", "/api/routines", { name: "PR digest", prompt: "Reply with one line.", botId, schedule }, 201);
    expect(routine).toMatchObject({ nextRunAt: null, enabled: true, schedule: { type: "app_event", toolkit: "github", trigger: "GITHUB_PULL_REQUEST_EVENT", config: { owner: "acme", repo: "web" } } });
    await expect.poll(async () => (await api("GET", "/api/routines")).routines.find((candidate: any) => candidate.id === routine.id)?.eventTrouble, { timeout: 30_000 })
      .toMatch(/Composio API key/);
    expect((await api("GET", "/api/app-events/triggers?toolkit=github", undefined, 409)).error).toMatch(/Composio API key/);
    expect((await api("POST", "/api/routines", { name: "Bad", prompt: "x", botId, schedule: { ...schedule, config: { secret_token: "x" } } }, 400)).error).toMatch(/never stores/);

    const { run } = await api("POST", `/api/routines/${routine.id}/run`, undefined, 201);
    await expect.poll(async () => (await api("GET", "/api/routines")).runs.find((candidate: any) => candidate.id === run.id)?.status, { timeout: 30_000 }).toBe("completed");

    await server.stop();
    await server.start();
    const after = (await api("GET", "/api/routines")).routines.find((candidate: any) => candidate.id === routine.id);
    expect(after).toMatchObject({ nextRunAt: null, schedule: { type: "app_event", trigger: "GITHUB_PULL_REQUEST_EVENT" } });
  } finally {
    await server.close();
  }
}, 120_000);
