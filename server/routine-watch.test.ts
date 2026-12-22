import { describe, expect, it } from "vitest";

import type { RoutineScriptJson } from "../shared/routines.ts";
import { scanScript, type ScriptTools } from "./routine-script.ts";
import { runScript } from "./routine-script-runner.ts";
import { readWatch, watchOf, watchScript } from "./routine-watch.ts";

const MINUTE = 60_000;

function watcher(watch: Record<string, unknown>, answers: (args: Record<string, unknown>) => unknown) {
  const { code, args } = watchScript(watch);
  const scan = scanScript(code);
  if (!scan.ok) throw new Error(scan.error);
  const calls: Array<{ app: string; tool: string; args: Record<string, unknown>; account?: string }> = [];
  const tools: ScriptTools = {
    app: async (call) => { calls.push(call as never); return answers(call.args as Record<string, unknown>); },
    mcp: async (call) => { calls.push(call as never); return answers(call.args); },
    shell: async () => ({ ok: true, output: "" }),
    browser: async () => null,
    fetch: async () => ({ status: 200, headers: {}, body: "" }),
  } as ScriptTools;
  let state: RoutineScriptJson | null = null;
  return {
    uses: scan.uses,
    calls,
    async tick(now = 0) {
      const outcome = await runScript({ code, args, uses: scan.uses, state, now, runs: 0, tools });
      if (outcome.ok && outcome.state !== undefined) state = outcome.state;
      return outcome;
    },
  };
}

const mail = (ids: string[]) => ({ messages: ids.map((id) => ({ messageId: id, subject: `About ${id}`, labelIds: id.startsWith("u") ? ["UNREAD"] : [] })) });

describe("a watch", () => {
  it("names exactly its app for approval and wakes the bot only for items it has not seen, after a quiet first look", async () => {
    let inbox = ["u1", "r2"];
    const w = watcher({ app: "Gmail", tool: "GMAIL_FETCH_EMAILS", args: { query: "in:inbox" }, account: "gmail_work", items: "messages", id: "messageId", fields: ["subject"], op: "new_items",
      filter: [{ field: "labelIds", op: "contains", value: "UNREAD" }], page: { sizeArg: "max_results", size: 20 } }, () => mail(inbox));
    expect(w.uses).toEqual(["app:gmail"]);
    expect(await w.tick()).toMatchObject({ ok: true, output: expect.stringContaining("First look: 1 items noted") });
    expect(w.calls[0]).toMatchObject({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", args: { query: "in:inbox", max_results: 20 }, account: "gmail_work" });
    expect((await w.tick())).not.toHaveProperty("send");
    inbox = ["u3", "r4", "u1"];
    const woke = await w.tick();
    expect(woke).toMatchObject({ ok: true, send: { prompt: expect.stringContaining("About u3") } });
    expect(JSON.parse((woke as { send: { prompt: string } }).send.prompt)).toMatchObject({ what: "new items", count: 1, items: [{ subject: "About u3" }] });
    expect(await w.tick()).not.toHaveProperty("send");
  });

  it("reads a server the person added in place of an app", async () => {
    let issues = [{ id: "1", title: "Old" }];
    const watch = { server: "linear", tool: "list_issues", args: { open: true }, op: "new_items", fields: ["title"] };
    const w = watcher(watch, () => ({ issues }));
    expect(w.uses).toEqual(["mcp:linear:list_issues"]);
    await w.tick();
    expect(w.calls[0]).toMatchObject({ server: "linear", tool: "list_issues", args: { open: true } });
    issues = [{ id: "2", title: "New" }, ...issues];
    expect(await w.tick()).toMatchObject({ send: { prompt: expect.stringContaining("New") } });
    expect(watchOf(watchScript(watch))).toMatchObject({ server: "linear", tool: "list_issues" });
    expect(() => readWatch({ ...watch, app: "gmail" })).toThrow("app or server, not both");
    expect(() => readWatch({ ...watch, account: "work" })).toThrow("its own sign-in");
  });

  it("follows the page token up to its page limit", async () => {
    const pages: Record<string, unknown> = { "": { messages: [{ id: "a" }], next: "p2" }, p2: { messages: [{ id: "b" }], next: "p3" }, p3: { messages: [{ id: "c" }] } };
    const w = watcher({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", op: "new_items", page: { tokenArg: "page_token", tokenField: "next", pages: 2 } }, (args) => pages[String(args.page_token ?? "")]);
    expect(await w.tick()).toMatchObject({ output: expect.stringContaining("Read 2 items") });
    expect(w.calls.map((call) => call.args.page_token)).toEqual([undefined, "p2"]);
  });

  it("reports what changed, was added or went, and a single value that changed", async () => {
    let rows = [{ id: "1", status: "open" }, { id: "2", status: "open" }];
    const list = watcher({ app: "linear", tool: "LINEAR_LIST_ISSUES", op: "diff", fields: ["status"] }, () => ({ issues: rows }));
    await list.tick();
    expect(await list.tick()).not.toHaveProperty("send");
    rows = [{ id: "1", status: "done" }, { id: "3", status: "open" }];
    expect(JSON.parse((await list.tick() as { send: { prompt: string } }).send.prompt)).toMatchObject({ changed: 1, added: 1, removed: ["2"], items: [{ status: "done" }, { status: "open" }] });

    let price = 10;
    const single = watcher({ app: "stripe", tool: "STRIPE_GET_BALANCE", op: "diff", value: "available.0.amount" }, () => ({ available: [{ amount: price }] }));
    await single.tick();
    price = 12;
    expect(JSON.parse((await single.tick() as { send: { prompt: string } }).send.prompt)).toMatchObject({ what: "changed", value: 12 });
  });

  it("wakes the bot once when a count or value crosses its line, and again only after it went back", async () => {
    let open = 2;
    const w = watcher({ app: "github", tool: "GITHUB_LIST_ISSUES", op: "crossed", above: 3 }, () => Array.from({ length: open }, (_, i) => ({ id: i })));
    expect(await w.tick()).not.toHaveProperty("send");
    open = 5;
    expect(await w.tick()).toMatchObject({ send: { prompt: expect.stringContaining("above 3: 5") } });
    expect(await w.tick()).not.toHaveProperty("send");
    open = 1;
    await w.tick();
    open = 4;
    expect(await w.tick()).toHaveProperty("send");
  });

  it("says once when nothing new arrived for its minutes", async () => {
    let ids = ["a"];
    const w = watcher({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", op: "stale", staleMinutes: 60 }, () => ({ messages: ids.map((id) => ({ id })) }));
    await w.tick(0);
    expect(await w.tick(30 * MINUTE)).not.toHaveProperty("send");
    expect(await w.tick(61 * MINUTE)).toMatchObject({ send: { prompt: expect.stringContaining("nothing new for 60 minutes") } });
    expect(await w.tick(90 * MINUTE)).not.toHaveProperty("send");
    ids = ["a", "b"];
    await w.tick(100 * MINUTE);
    expect(await w.tick(170 * MINUTE)).toHaveProperty("send");
  });

  it("fails with a plain reason when the list or value is not where it says", async () => {
    const w = watcher({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", op: "new_items", items: "messages" }, () => ({ messages: "none" }));
    expect(await w.tick()).toMatchObject({ ok: false, error: expect.stringContaining('items "messages" is not a list') });
  });

  it("refuses a watch it cannot run, before anything is saved", () => {
    expect(() => readWatch({ app: "gmail", tool: "GMAIL_FETCH_EMAILS" })).toThrow(/op is one of new_items/);
    expect(() => readWatch({ app: "gmail", tool: "COMPOSIO_SEARCH_TOOLS", op: "new_items" })).toThrow(/Composio's own tools/);
    expect(() => readWatch({ app: "gmail\"); evil(\"", tool: "X", op: "new_items" })).toThrow(/toolkit/);
    expect(() => readWatch({ app: "gmail", tool: "GMAIL_X", op: "crossed" })).toThrow(/above or below/);
    expect(() => readWatch({ app: "gmail", tool: "GMAIL_X", op: "new_items", filter: [{ field: "a", op: "matches", value: "(" }] })).toThrow(/not a valid regular expression/);
    expect(() => readWatch({ app: "gmail", tool: "GMAIL_X", op: "new_items", code: "x" })).toThrow(/code is not a watch field/);
    expect(() => readWatch({ app: "gmail", tool: "GMAIL_X", op: "new_items", page: { size: 20 } })).toThrow(/go together/);
  });

  it("is recognized from its saved script, and an account name never becomes code", () => {
    const script = watchScript({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", op: "new_items", account: "a\"); throw 1; (\"" });
    expect(watchOf(script)).toMatchObject({ app: "gmail", op: "new_items" });
    expect(watchOf({ code: "return;", args: script.args })).toBeUndefined();
    expect(scanScript(script.code)).toEqual({ ok: true, uses: ["app:gmail"] });
  });
});

describe("a watch on its approval card and in trigger_info", () => {
  it("shows the watch and what it reads, not the program", async () => {
    const { scriptCardLines } = await import("./routine-request-script.ts");
    const { cleanScript } = await import("./routine-input.ts");
    const script = cleanScript(watchScript({ app: "gmail", tool: "GMAIL_FETCH_EMAILS", op: "new_items" }));
    const lines = scriptCardLines(script, "en");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("Watch, no code");
    expect(lines[0]).toContain("connected app gmail");
    expect(lines[0]).toContain('"op":"new_items"');
    expect(lines.join("\n")).not.toContain("const w = args.watch");
  });
});
