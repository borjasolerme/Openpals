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
  it("shows a working run as its goal, its latest steps and what the bot does now, counting the turn once", () => {
    const working = message("working", "Luna is reviewing the second draft.");
    working.goalRun = {
      ...working.goalRun!,
      steps: [1, 2, 3, 4].map((turn) => ({ turn, text: `Step ${turn} done` })),
      doing: "Check the links",
      turnCount: 5,
    };
    const markup = renderToStaticMarkup(createElement(GoalRunCard, { message: working }));

    expect(markup).toContain("Team goal");
    expect(markup).toContain("Write and polish the launch announcement");
    expect(markup).toContain("Working");
    expect(markup).not.toContain("Step 1 done");
    expect(markup).toContain("Step 2 done");
    expect(markup).toContain("Step 4 done");
    expect(markup).toContain("Check the links");
    expect(markup).toContain("Show all 4 steps");
    expect(markup).toContain("Luna is reviewing the second draft.");
    expect(markup).toContain("Sprout coordinating · Turn 5 of 12");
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
    expect(markup).toContain("Sprout coordinating · 5 turns");
  });

  it("shows a one-on-one run as the bot's own goal, with Stop only while it works", () => {
    const working = renderToStaticMarkup(createElement(GoalRunCard, { message: message("working"), solo: true, onStop: () => {} }));
    expect(working).toContain(">Goal</h3>");
    expect(working).toContain("Sprout · Turn 2 of 12");
    expect(working).toContain("Getting started");
    expect(working).not.toContain("coordinating");
    expect(working).toContain(">Stop</button>");
    const done = renderToStaticMarkup(createElement(GoalRunCard, { message: message("completed"), solo: true, onStop: () => {} }));
    expect(done).toContain("Sprout · 5 turns");
    expect(done).not.toContain("<button");
    expect(renderToStaticMarkup(createElement(GoalRunCard, { message: message("working") }))).not.toContain("<button");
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
