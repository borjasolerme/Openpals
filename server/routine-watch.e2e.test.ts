import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { launchVerificationServer } from "../scripts/control-openpals.ts";
import { watchScript } from "./routine-watch.ts";
import { startFakeConnectedApps, type FakeConnectedApps } from "./testing/fake-connected-apps.ts";

// A routine with a watch end to end on a real server (temporary home, the fake Claude CLI) against a stand-in Composio
// project. Nothing here reaches a real Google account or a model.
const MINUTE = 60_000;

type Fixture = Awaited<ReturnType<typeof launchVerificationServer>>;

const mail = (id: string, subject: string, unread = true) => ({
  messageId: id, threadId: `thread-${id}`, messageTimestamp: new Date(Date.now() - MINUTE).toISOString(),
  sender: "Ada <ada@example.test>", subject, labelIds: unread ? ["INBOX", "UNREAD"] : ["INBOX"],
});

describe("a routine with a watch", () => {
  let apps: FakeConnectedApps;
  let fixture: Fixture;
  let routineId: string;
  const api = async (method: string, path: string, body?: unknown, status = 200) => {
    const response = await fetch(`${fixture.info.url}${path}`, {
      method, headers: { "content-type": "application/json", origin: fixture.info.url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json() as any;
    expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBe(status);
    return value;
  };
  const runNow = async () => {
    const { run } = await api("POST", `/api/routines/${routineId}/run`, undefined, 201);
    await expect.poll(async () => (await api("GET", "/api/routines")).runs.find((one: any) => one.id === run.id)?.status, { timeout: 30_000 }).toMatch(/completed|failed/);
    const { routines, runs } = await api("GET", "/api/routines");
    return { routine: routines.find((one: any) => one.id === routineId), run: runs.find((one: any) => one.id === run.id) };
  };

  beforeAll(async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    apps = await startFakeConnectedApps();
    fixture = await launchVerificationServer({ ...process.env, ...apps.env });
    const bot = (await api("POST", "/api/bots", { name: "Support" }, 201)).bot;
    const script = watchScript({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", args: { query: "in:inbox" }, items: "messages", id: "messageId", fields: ["sender", "subject"],
      filter: [{ field: "labelIds", op: "contains", value: "UNREAD" }], op: "new_items", page: { sizeArg: "max_results", size: 20 } });
    routineId = (await api("POST", "/api/routines", { name: "Support mail", prompt: "Answer new support mail.", botId: bot.id, enabled: false,
      schedule: { type: "interval", everyMinutes: 10, anchorAt: Date.now() + 10 * MINUTE }, script }, 201)).routine.id;
  }, 120_000);

  afterAll(async () => {
    await fixture?.close();
    await apps?.close();
    vi.restoreAllMocks();
  });

  it("tests the watch when it is saved, reading Gmail 20 at a time, and acts on nothing", async () => {
    apps.emails = [mail("m1", "Refund please")];
    await expect.poll(async () => (await api("GET", "/api/routines")).routines.find((one: any) => one.id === routineId)?.scriptTest, { timeout: 30_000 }).toMatchObject({ ok: true });
    expect(apps.calls[0]).toMatchObject({ tool: "GMAIL_FETCH_EMAILS", arguments: { query: "in:inbox", max_results: 20 } });
    expect((await api("GET", "/api/routines")).runs).toEqual([]);
  });

  it("notes what is there at its first look, then wakes the bot only with unread mail it has not seen", async () => {
    const first = await runNow();
    expect(first.run).toMatchObject({ status: "completed", report: { state: "quiet" } });
    expect(first.routine.scriptRun.output).toContain("First look: 1 items noted");

    apps.emails = [mail("m2", "Where is my order?"), mail("m3", "Newsletter", false), mail("m1", "Refund please")];
    const woke = await runNow();
    expect(woke.routine.scriptRun).toMatchObject({ outcome: "sent", failures: 0 });
    expect(woke.run.prompt).toContain("Answer new support mail.");
    expect(woke.run.prompt).toContain("Where is my order?");
    expect(woke.run.prompt).not.toContain("Newsletter");
    expect(woke.run.prompt).not.toContain("Refund please");
  });

  it("counts a Gmail error as a failed check, and the second in a row has the bot do the job without it", async () => {
    apps.gmailError = "Gmail is unavailable";
    const once = await runNow();
    expect(once.routine).toMatchObject({ checkTrouble: expect.stringContaining("Gmail is unavailable"), scriptRun: { failures: 1 } });
    const twice = await runNow();
    expect(twice.routine.scriptRun).toMatchObject({ failures: 2, output: expect.stringContaining("did the whole job without it") });
    expect(twice.run.prompt).toContain("could not check this time");
    apps.gmailError = undefined;
    const back = await runNow();
    expect(back.routine.scriptRun).toMatchObject({ failures: 0 });
    expect(back.routine.checkTrouble).toBeUndefined();
  });
});
