/** Durable progress receipt for one goal-driven channel run. */
export type GroupGoalRunStatus =
  | "working"
  | "completed"
  | "needs-input"
  | "blocked"
  | "limit-reached"
  /** The operator (or a guard) parked the run. */
  | "paused"
  | "stopped"
  | "failed";

/** One finished turn of a run: its number, and the bot's own short note on what it did. */
export interface GoalRunStep {
  turn: number;
  text: string;
}

/** How many finished turns a card keeps. */
export const GOAL_RUN_STEPS_KEPT = 30;

export interface GroupGoalRunCardData {
  runId: string;
  goal: string;
  status: GroupGoalRunStatus;
  coordinatorBotId: string;
  coordinatorName: string;
  turnCount: number;
  maxTurns: number;
  detail?: string;
  /** Finished turns, oldest first, at most GOAL_RUN_STEPS_KEPT. */
  steps?: GoalRunStep[];
  /** What the bot was told to do next, while the run works. */
  doing?: string;
  startedAt: number;
  finishedAt?: number;
}
