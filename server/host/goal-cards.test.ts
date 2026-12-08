import { describe, expect, it } from "vitest";

import { GOAL_RUN_STEPS_KEPT, type GroupGoalRunCardData } from "../../shared/group-goal-run.ts";
import type { Message, Store } from "../store.ts";
import { createGoalCards } from "./goal-cards.ts";

function cards() {
  const rows: Message[] = [];
  const store = {
    appendMessage: (_threadId: string, message: Partial<Message>) => {
      const row = { id: `m${rows.length + 1}`, at: 1, ...message } as Message;
      rows.push(row);
      return row;
    },
    bot: () => null,
    messagesFor: () => rows,
    patchMessage: (_threadId: string, id: string, patch: Partial<Message>) => {
      const row = rows.find((one) => one.id === id)!;
      Object.assign(row, patch);
      return row;
    },
  } as unknown as Pick<Store, "appendMessage" | "bot" | "messagesFor" | "patchMessage">;
  const goals = createGoalCards({ store, routines: () => null, notify: () => {}, routineSourceOwner: () => null, routineSourceThread: () => null });
  const card = (): GroupGoalRunCardData => rows[0]!.goalRun!;
  return { goals, card };
}

describe("goal cards", () => {
  it("keeps each finished turn's note as a step, and the next step as what the bot is doing", () => {
    const { goals, card } = cards();
    const run = goals.start("th", { id: "b", name: "Sprout", color: "blue" }, "Ship the post", "r1");
    run.turnCount = 1;
    goals.progress("th", run, "");
    expect(card()).toMatchObject({ status: "working", turnCount: 1 });
    expect(card().detail).toBeUndefined();
    goals.stepped("th", run, "Wrote the  first draft", "Check the links");
    expect(card()).toMatchObject({ steps: [{ turn: 1, text: "Wrote the first draft" }], doing: "Check the links" });
    run.turnCount = 2;
    goals.progress("th", run, "");
    expect(card().turnCount).toBe(2);
    goals.finish("th", run, "completed", "Published.", () => true);
    expect(card()).toMatchObject({ status: "completed", detail: "Published.", steps: [{ turn: 1, text: "Wrote the first draft" }] });
    expect(card().doing).toBeUndefined();
  });

  it("keeps only the latest steps", () => {
    const { goals, card } = cards();
    const run = goals.start("th", { id: "b", name: "Sprout", color: "blue" }, "Ship the post", "r1");
    for (let turn = 1; turn <= GOAL_RUN_STEPS_KEPT + 5; turn += 1) {
      run.turnCount = turn;
      goals.stepped("th", run, `Turn ${turn}`, "Next");
    }
    expect(card().steps).toHaveLength(GOAL_RUN_STEPS_KEPT);
    expect(card().steps![0]!.turn).toBe(6);
  });
});
