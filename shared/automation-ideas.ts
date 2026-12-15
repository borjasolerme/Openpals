/** One card of the weekly review: an automation a bot could add, or a change to one it already runs. */
export interface AutomationIdea {
  id: string;
  botId: string;
  kind: "new" | "better";
  /** The card's headline, in the person's language. */
  title: string;
  /** One sentence on what in the week's conversations or runs it comes from. */
  why: string;
  /** A short line under it: when it runs, or the fact behind a change. */
  meta: string;
  /** For "better": the automation it changes. */
  routineId?: string;
  createdAt: number;
}

/** `GET /api/automation-ideas` and the `automation-ideas` live frame. */
export interface AutomationIdeasState {
  /** Changes with every review that leaves cards, so a client can tell a new week's cards from ones already dismissed. */
  batchId: string | null;
  ideas: AutomationIdea[];
  reviewing: boolean;
  lastReviewAt: number | null;
  nextReviewAt: number | null;
}

export type AutomationIdeaDecision = "yes" | "no";
