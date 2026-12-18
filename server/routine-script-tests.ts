import type { RoutineScriptTest } from "../shared/routines.ts";

/** The test runs under way, by routine, so a trigger call can hand the bot the test of the code it just saved. */
export class PendingScriptTests {
  private readonly tests = new Map<string, { sha256: string; done: Promise<RoutineScriptTest | undefined> }>();

  track(routineId: string, sha256: string, done: Promise<RoutineScriptTest | undefined>): void {
    this.tests.set(routineId, { sha256, done });
    void done.finally(() => { if (this.tests.get(routineId)?.done === done) this.tests.delete(routineId); });
  }

  /** The test of this code once it ends, nothing past `waitMs`; `kept` when none is under way for it. */
  async wait(routineId: string, sha256: string, waitMs: number, kept: RoutineScriptTest | undefined): Promise<RoutineScriptTest | undefined> {
    const pending = this.tests.get(routineId);
    if (pending?.sha256 !== sha256) return kept?.sha256 === sha256 ? { ...kept } : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), waitMs); });
    try { return await Promise.race([pending.done, late]); } finally { clearTimeout(timer); }
  }
}

const RUN_REPORTED_FAILED = (reason: string) => `The bot reported this run failed: ${reason}`;

/** What bots reported about their runs under way: the reason each one failed, read once when its turn ends. */
export class ReportedRunFailures {
  private readonly reasons = new Map<string, string>();
  note(runId: string, reason: string): true { this.reasons.set(runId, reason); return true; }
  take(runId: string): string | undefined {
    const reason = this.reasons.get(runId);
    this.reasons.delete(runId);
    return reason === undefined ? undefined : RUN_REPORTED_FAILED(reason);
  }
}
