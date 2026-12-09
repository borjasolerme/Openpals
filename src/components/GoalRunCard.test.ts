import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { GroupGoalRunCardData } from "../../shared/group-goal-run";
import type { Message } from "@/state/store-types";
import { GoalRunCard } from "./GoalRunCard";

function message(status: GroupGoalRunCardData["status"], detail?: string): Message {
  return {
    id: "goal-run-card",
    role: "bot",
    kind: "goal.run",
    at: 1,
    goalRun: {
      runId: "run-1",
      goal: "Write and polish the launch announcement",
      status,
      coordinatorBotId: "bot-1",
      coordinatorName: "Sprout",
      turnCount: status === "working" ? 2 : 5,
      maxTurns: 12,
      detail,
      startedAt: 1,
    },
  };
}

describe("GoalRunCard", () => {
  it("shows a working run as its goal, its latest four steps, numbered, and what the bot does now, with no footer", () => {
    const working = message("working", "Luna is reviewing the second draft.");
    working.goalRun = {
      ...working.goalRun!,
      steps: [1, 2, 3, 4, 5].map((turn) => ({ turn, text: `Step ${turn} done` })),
      doing: "Check the links",
      turnCount: 6,
    };
    const markup = renderToStaticMarkup(createElement(GoalRunCard, { message: working }));

    expect(markup).toContain("Team goal");
    expect(markup).toContain("Write and polish the launch announcement");
    expect(markup).toContain("Working");
    expect(markup).not.toContain("Step 1 done");
    expect(markup).toContain("Step 2 done");
    expect(markup).toContain("Step 5 done");
    expect(markup).toMatch(/>6<\/span><span[^>]*>Check the links</);
    expect(markup).toContain("Show all 5 steps");
    expect(markup).toContain("Luna is reviewing the second draft.");
    expect(markup).not.toContain("Turn");
    expect(markup).not.toContain("coordinating");
    expect(markup).toContain('data-status="working"');
  });

  it.each([
    ["completed", "Done"],
    ["needs-input", "Needs your input"],
    ["blocked", "Blocked"],
    ["limit-reached", "Ran out of turns"],
    ["stopped", "Stopped"],
    ["failed", "Failed"],
  ] as const)("renders the %s terminal status", (status, label) => {
    const markup = renderToStaticMarkup(createElement(GoalRunCard, { message: message(status) }));
    expect(markup).toContain(label);
    expect(markup).toContain("5 steps");
  });

  it("shows a one-on-one run as the bot's own goal, with no step list before its first step and no buttons", () => {
    const working = renderToStaticMarkup(createElement(GoalRunCard, { message: message("working"), solo: true }));
    expect(working).toContain(">Goal</h3>");
    expect(working).not.toContain("<ol");
    expect(working).not.toContain("<button");
    expect(working).not.toContain("Sprout");
    const done = renderToStaticMarkup(createElement(GoalRunCard, { message: message("completed"), solo: true }));
    expect(done).toContain("5 steps");
  });

  it("names a step without a summary and counts a one-step run in the singular", () => {
    const done = message("completed");
    done.goalRun = { ...done.goalRun!, turnCount: 1, steps: [{ turn: 1, text: " " }] };
    const markup = renderToStaticMarkup(createElement(GoalRunCard, { message: done }));
    expect(markup).toContain("Worked toward the goal");
    expect(markup).toContain(">1 step<");
  });

  it("keeps an incomplete payload readable", () => {
    const legacy: Message = {
      id: "goal-run-fallback",
      role: "bot",
      kind: "goal.run",
      at: 1,
      text: "The channel goal is complete.",
    };
    expect(renderToStaticMarkup(createElement(GoalRunCard, { message: legacy })))
      .toContain("The channel goal is complete.");
  });
});
