import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAutomationIdeas,
  lastReviewSlot,
  nextReviewSlot,
  readIdeaReply,
  reviewDue,
  type AutomationIdeasDeps,
  type IdeaRoutine,
} from "./automation-ideas.ts";
import { RoutineManager } from "./routines.ts";
import { newestThatFit } from "./text-budget.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const MONDAY_10 = new Date(2026, 11, 14, 10, 0, 0).getTime();

function setup(replies: string[], overrides: Partial<AutomationIdeasDeps> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "openpals-ideas-"));
  dirs.push(dir);
  const clock = { now: MONDAY_10 };
  const manager = new RoutineManager({
    file: join(dir, "routines.json"),
    now: () => clock.now,
    botState: () => "busy",
    goalState: () => "busy",
    createTask: () => null,
    startTurn: async () => {},
  });
  const daily = manager.create({ name: "Daily mail", prompt: "Read the inbox. Read the inbox. Summarize it.", botId: "b1", schedule: { type: "daily", time: "08:00", weekdays: [1, 2, 3, 4, 5] } });
  const prompts: string[] = [];
  const submit = vi.fn(async () => {});
  const ask = vi.fn(async () => {});
  const announce = vi.fn();
  const generateText = vi.fn(async (prompt: string) => {
    prompts.push(prompt);
    return replies.shift() ?? '{"ideas":[]}';
  });
  const routines = (botId: string): IdeaRoutine[] => manager.listRoutines().filter((routine) => routine.botId === botId).map((routine) => ({
    id: routine.id,
    name: routine.name,
    instructions: routine.prompt,
    schedule: routine.schedule,
    enabled: routine.enabled,
    updatedAt: routine.updatedAt,
    hasCheck: Boolean(routine.script),
    runs: [{ at: clock.now - 3_600_000, status: "failed", note: "timeout" }],
  }));
  const ideas = createAutomationIdeas({
    file: join(dir, "automation-ideas.json"),
    now: () => clock.now,
    enabled: () => true,
    bots: () => [{ id: "b1", name: "Mia", threadId: "t1" }],
    conversation: () => ["2026-12-08T09:00 Person: summarize my investors", "2026-12-14T09:00 Person: investors summary again please"],
    routines,
    manager: () => manager,
    engine: () => ({ via: "engine", generateText }),
    busy: () => false,
    submit,
    ask,
    needChecks: () => [],
    announce,
    changed: () => {},
    timeZone: () => "UTC",
    ...overrides,
  });
  return { clock, dir, manager, daily, ideas, prompts, submit, ask, announce, generateText };
}

const newIdea = (title = "Investor summary every Monday", evidence = 3) => ({
  kind: "new",
  title,
  why: "You asked for it twice this week.",
  meta: "Monday · 9:00",
  evidence,
  proposal: { action: "create", routine: { name: "Investor summary", instructions: "Summarize investor news.", schedule: { type: "weekly", time: "09:00", weekdays: ["monday"] } } },
});

const betterIdea = (routineId: string) => ({
  kind: "better",
  title: "Shorter daily mail",
  why: "2 of 14 runs failed and the rules repeat.",
  meta: "2 of 14 runs failed",
  evidence: 2,
  proposal: { action: "update", routineId, changes: { instructions: "Read only new mail and summarize it." } },
});

describe("review times", () => {
  it("is due once Monday 09:00 has passed since the last review", () => {
    const sunday = new Date(2026, 11, 13, 20, 0).getTime();
    expect(new Date(lastReviewSlot(MONDAY_10)).getDay()).toBe(1);
    expect(new Date(lastReviewSlot(MONDAY_10)).getHours()).toBe(9);
    expect(nextReviewSlot(MONDAY_10) - lastReviewSlot(MONDAY_10)).toBeGreaterThan(6 * 86_400_000);
    expect(reviewDue({ since: sunday }, MONDAY_10)).toBe(true);
    expect(reviewDue({ since: sunday, lastReviewAt: MONDAY_10 - 60_000 }, MONDAY_10)).toBe(false);
    expect(reviewDue({ since: MONDAY_10 }, MONDAY_10 + 3_600_000)).toBe(false);
  });
});

describe("readIdeaReply", () => {
  it("reads bare or fenced JSON and drops what does not fit", () => {
    expect(readIdeaReply(JSON.stringify({ ideas: [newIdea()] }))).toHaveLength(1);
    expect(readIdeaReply("Here:\n```json\n" + JSON.stringify({ ideas: [newIdea()] }) + "\n```")).toHaveLength(1);
    expect(readIdeaReply("no json")).toEqual([]);
    expect(readIdeaReply('{"ideas":[{"kind":"other"}]}')).toEqual([]);
  });
});

describe("newestThatFit", () => {
  it("keeps the newest lines within the limit", () => {
    expect(newestThatFit(["aaaa", "bbbb", "cccc"], 10)).toEqual(["bbbb", "cccc"]);
  });
});

describe("weekly review", () => {
  it("keeps ideas with evidence that would apply and announces them", async () => {
    const replies: string[] = [];
    const { ideas, daily, announce } = setup(replies);
    replies.push(JSON.stringify({ ideas: [newIdea(), newIdea("Weak idea", 1), betterIdea(daily.id), betterIdea("someone-else")] }));
    expect(await ideas.review()).toBe(2);
    const state = ideas.state();
    expect(state.ideas.map((idea) => idea.kind)).toEqual(["new", "better"]);
    expect(state.ideas[1]!.routineId).toBe(daily.id);
    expect(state.batchId).toBeTruthy();
    expect(state.ideas[0]).not.toHaveProperty("proposal");
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it("drops a proposal the routine service would refuse", async () => {
    const broken = { ...newIdea(), proposal: { action: "create", routine: { name: "", instructions: "x", schedule: { type: "weekly", time: "99:99", weekdays: [] } } } };
    const { ideas, announce } = setup([JSON.stringify({ ideas: [broken] })]);
    expect(await ideas.review()).toBe(0);
    expect(ideas.state().ideas).toEqual([]);
    expect(announce).not.toHaveBeenCalled();
  });

  it("drops a new automation the bot already has", async () => {
    const same = { ...newIdea(), proposal: { action: "create", routine: { name: "daily mail", instructions: "Read the inbox.", schedule: { type: "weekly", time: "08:00", weekdays: ["monday"] } } } };
    const { ideas } = setup([JSON.stringify({ ideas: [same] })]);
    expect(await ideas.review()).toBe(0);
  });

  it("leaves the last cards and stays quiet when a week has nothing", async () => {
    const { ideas, clock, announce } = setup([JSON.stringify({ ideas: [newIdea()] }), '{"ideas":[]}']);
    await ideas.review();
    const first = ideas.state().batchId;
    clock.now += 7 * 86_400_000;
    expect(await ideas.review()).toBe(0);
    expect(ideas.state().batchId).toBe(first);
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it("skips a busy bot and a bot with nothing to read", async () => {
    const busy = setup([JSON.stringify({ ideas: [newIdea()] })], { busy: () => true });
    expect(await busy.ideas.review()).toBe(0);
    expect(busy.generateText).not.toHaveBeenCalled();
    const quiet = setup([JSON.stringify({ ideas: [newIdea()] })], { conversation: () => [], routines: () => [] });
    expect(await quiet.ideas.review()).toBe(0);
    expect(quiet.generateText).not.toHaveBeenCalled();
  });
});

describe("deciding", () => {
  it("applies a yes in the bot's chat and removes the card", async () => {
    const { ideas, submit } = setup([JSON.stringify({ ideas: [newIdea()] })]);
    await ideas.review();
    const [idea] = ideas.state().ideas;
    expect(await ideas.decide(idea!.id, "yes", "ada")).toEqual({ ok: true });
    expect(submit).toHaveBeenCalledWith("b1", "t1", expect.objectContaining({ action: "create" }));
    expect(ideas.state().ideas).toEqual([]);
  });

  it("keeps the card when applying fails", async () => {
    const { ideas } = setup([JSON.stringify({ ideas: [newIdea()] })], { submit: async () => { throw new Error("Automations are paused"); } });
    await ideas.review();
    const [idea] = ideas.state().ideas;
    expect(await ideas.decide(idea!.id, "yes", "ada")).toEqual({ ok: false, status: 422, error: "Automations are paused" });
    expect(ideas.state().ideas).toHaveLength(1);
  });

  it("remembers a no, tells the next review, and filters a repeat", async () => {
    const { ideas, clock, prompts, dir } = setup([JSON.stringify({ ideas: [newIdea()] }), JSON.stringify({ ideas: [newIdea("investor summary every monday")] })]);
    await ideas.review();
    const [idea] = ideas.state().ideas;
    await ideas.decide(idea!.id, "no", "ada");
    expect(JSON.parse(readFileSync(join(dir, "automation-ideas.json"), "utf8")).declined).toHaveLength(1);
    clock.now += 7 * 86_400_000;
    expect(await ideas.review()).toBe(0);
    expect(prompts[1]).toContain("- Investor summary every Monday");
  });

  it("refuses an improvement to an automation that changed since the review", async () => {
    const replies: string[] = [];
    const { ideas, daily, manager, clock, submit } = setup(replies);
    replies.push(JSON.stringify({ ideas: [betterIdea(daily.id)] }));
    await ideas.review();
    const [idea] = ideas.state().ideas;
    expect(idea?.routineId).toBe(daily.id);
    clock.now += 60_000;
    manager.update(daily.id, { name: "Daily mail, renamed" });
    expect(await ideas.decide(idea!.id, "yes", "ada")).toMatchObject({ ok: false, status: 409 });
    expect(submit).not.toHaveBeenCalled();
    expect(ideas.state().ideas).toEqual([]);
  });

  describe("an automation that mostly finds nothing", () => {
    const need = (routineId: string) => ({ botId: "b1", routineId, title: "Have “Daily mail” look first", why: "It ran 40 times and 38 found nothing.", meta: "Fewer AI runs", request: "Give “Daily mail” a check." });

    it("gets a card before any AI review, whose yes sends the request to its bot as that person", async () => {
      const needs: ReturnType<typeof need>[] = [];
      const { ideas, daily, ask, submit, manager } = setup([], { needChecks: () => needs });
      needs.push(need(daily.id));
      expect(await ideas.review()).toBe(1);
      const [idea] = ideas.state().ideas;
      expect(idea).toMatchObject({ kind: "check", routineId: daily.id });
      expect(idea).not.toHaveProperty("request");
      manager.update(daily.id, { name: "Daily mail, renamed" });
      expect(await ideas.decide(idea!.id, "yes", "ada")).toEqual({ ok: true });
      expect(ask).toHaveBeenCalledWith("ada", { ideaId: idea!.id, botId: "b1", threadId: "t1", text: "Give “Daily mail” a check." });
      expect(submit).not.toHaveBeenCalled();
      expect(ideas.state().ideas).toEqual([]);
    });

    it("is not offered again after a no", async () => {
      const needs: ReturnType<typeof need>[] = [];
      const { ideas, daily, clock, ask } = setup([], { needChecks: () => needs });
      needs.push(need(daily.id));
      await ideas.review();
      await ideas.decide(ideas.state().ideas[0]!.id, "no", "ada");
      clock.now += 7 * 86_400_000;
      expect(await ideas.review()).toBe(0);
      expect(ask).not.toHaveBeenCalled();
    });
  });
});
