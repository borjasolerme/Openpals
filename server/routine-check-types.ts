import type { RoutineScriptRun, RoutineScriptTest } from "../shared/routines.ts";
import type { CheckHold } from "./routine-check-pacing.ts";
import type { Routine, RoutineRun } from "./routines.ts";

/** What a routine's checks found: items for one AI run, a sentence while an app cannot be read, and the next time they
 * have something to do on time. */
export interface RoutineCheckResult {
  run?: { prompt: string; key: string };
  trouble?: string;
  wakeAt?: number;
  /** A script's run, kept with the result. */
  script?: RoutineScriptRun;
  /** The script ended the routine. */
  done?: true;
  /** A Run now's line when nothing went to the AI. */
  quiet?: { output: string };
}

export interface RoutineChecks {
  /** Runs a routine's checks. With `hold` they may do only what needs no AI, and their items wait. */
  check(routine: Routine, context: { manual: boolean; hold?: CheckHold }): Promise<RoutineCheckResult>;
  /** Items handed to a run that was never queued. */
  release(key: string): void;
  /** A run holding checked items ended. Called again on later changes to that run. */
  settled(run: RoutineRun): void;
  /** Runs a routine's newly approved script once, acting on nothing it returns. */
  test?(routine: Routine): Promise<RoutineScriptTest>;
}

export const SCRIPT_LINES = {
  quietWeek: "The script found nothing for a week, so the bot ran once anyway to check it still works.",
  quiet: "The script found nothing for the AI, so no run started.",
  held: "The script asked to wake the bot while another run of this automation was going or its AI runs for the day were used up, so it kept nothing and asks again at its next run.",
  heldOnce: "The script asked to wake the bot while another run of this automation was going or its AI runs for the day were used up. It runs only once, so the bot was not woken.",
  capped: (runs: number) => `This automation has already woken the bot ${runs} times in 24 hours, the most it may, so it waits until one of those is a day old. Have its script check for something new before it wakes the bot.`,
  dropped: "The automation changed while its script ran, so what the script found was not kept.",
  failed: (failure: string) => `The script failed: ${failure}`,
  failedCalls: (call: string) => `A tool call in the script failed: ${call}`,
  fellBack: "The script could not check, so the bot did the whole job without it this time.",
} as const;
