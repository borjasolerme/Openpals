import { EscalationLedger, escalationChip, type Escalation, type EscalationKind } from "../escalations.ts";
import { AUTO_RETRY_LEAD, IncidentLedger, incidentChip, RETRY_BLOCKED, RETRY_LEAD, type Incident, type IncidentKind } from "../incidents.ts";
import { buildNotification, type Notification } from "../notify.ts";
import { quoteInNote } from "../peer-provenance.ts";
import { peerName } from "../peer-roster.ts";
import { redactSecretsInText } from "../redact.ts";
import { retriesTeammateThread, type RoutineFailureFacts } from "../routine-recovery.ts";
import type { BotRecord, Message, Store } from "../store.ts";

type PeerAsk = NonNullable<Message["peerAsk"]>;

export type EscalationOutcome = "person" | "muted" | "off" | "skipped" | "failed";

export interface TeammateNoticeDeps {
  store: Pick<Store, "bot" | "taskByThread" | "groupByThread" | "activePath">;
  assignerOf(threadId: string): unknown;
  notify(notification: Notification | null): void;
  threadBusy(botId: string, threadId: string): boolean;
  startTurn(botId: string, text: string, opts: { threadId: string; unattended?: boolean; peerAsk: PeerAsk }): Promise<unknown>;
  escalationsEnabled(): boolean;
  /** The thread's last run has ended but is still shutting down. */
  threadSettling?(threadId: string): boolean;
  /** The thread waits for a free slot and starts on its own. */
  threadQueued?(botId: string, threadId: string): boolean;
  /** Runs Openpals' automatic retry after the failed turn's own handling is done; the host's next tick by default. */
  schedule?(run: () => void): void;
  /** Security invariant: a read-and-draft run's prompt and reply carry mail and invite text, so its failures and
   * questions never become a notice. */
  quietThread?(botId: string, threadId: string): boolean;
  /** The language a line about this conversation is written in for its person (server/server-lines.ts). */
  threadLanguage?(threadId: string): string | undefined;
}

export function createTeammateNotices(deps: TeammateNoticeDeps) {
  const { store } = deps;
  const incidentLedger = new IncidentLedger();
  const escalationLedger = new EscalationLedger();
  const schedule = deps.schedule ?? ((run: () => void) => { setTimeout(run, 0).unref?.(); });

  /** Why a teammate's stopped thread cannot be retried now, in words the retrying bot can act on, or null. */
  function retryRefusal(botId: string, threadId: string): string | null {
    const blocked = deps.threadBusy(botId, threadId) ? (deps.threadSettling?.(threadId) ? "settling" : "running")
      : deps.threadQueued?.(botId, threadId) ? "queued" : null;
    if (blocked) return RETRY_BLOCKED[blocked];
    // A thread that finished a run since it was last reported has nothing to resume: resuming would redo finished work.
    const reportedAt = incidentLedger.lastAt(threadId);
    if (reportedAt !== undefined && store.activePath(threadId).some((line) => line.turnSucceeded === true && line.at > reportedAt)) {
      return "that thread has finished a run since it was reported — there is nothing to retry; read what it did before deciding anything else";
    }
    return null;
  }

  /** The one way a stopped thread runs again: a teammate's retry_thread (`by`) and Openpals' automatic retry both
   * start it here, after the same refusal checks. Throws the refusal, or why the start failed. */
  async function retryThread(input: { by?: BotRecord; bot: BotRecord; threadId: string; unattended: boolean; note?: string }): Promise<void> {
    const refused = retryRefusal(input.bot.id, input.threadId);
    if (refused) throw new Error(refused);
    const asker = input.by ?? input.bot;
    const name = peerName(asker.name);
    const lead = input.by
      ? `${RETRY_LEAD}${name}, a teammate, after this thread's last run stopped.${input.note ? ` Note from ${name}: ${quoteInNote(input.note, 300)}` : ""}`
      : `${AUTO_RETRY_LEAD}, once, before telling the person that this thread's last run failed.`;
    await deps.startTurn(input.bot.id, `${lead} Continue the request above from where it stopped and finish it. If the same problem comes back, say exactly what is blocking and stop.]`,
      { threadId: input.threadId, unattended: input.unattended, peerAsk: { botId: asker.id, name: asker.name, ...(input.unattended ? { unattended: true } : {}) } });
  }

  function tellThePerson(bot: BotRecord, threadId: string, chip: string): void {
    const group = store.groupByThread(threadId);
    deps.notify(buildNotification("incident", bot, threadId, chip, {
      avatarUrl: bot.avatarUrl,
      ...(group ? { group: { id: group.id, name: group.name } } : {}),
    }));
  }

  /** A failed run outside a room gets one retry from Openpals before the person hears. Never retried: a stall the turn
   * watchdog stopped (kind "stalled"), a stop, a refusal or a cap (retriesTeammateThread, from the failure's words and
   * `facts`), a run that answered a retry, and a thread a bot assigned, whose failure goes back to that bot.
   * `notified`: the person already heard of it another way (a usage limit's own notice). */
  function reportIncident(input: { kind: IncidentKind; bot: BotRecord; threadId: string; detail: string; facts?: RoutineFailureFacts; notified?: boolean }): void {
    const { bot, threadId } = input;
    if (deps.quietThread?.(bot.id, threadId)) return;
    if (deps.assignerOf(threadId)) return;
    const task = store.taskByThread(bot.id, threadId);
    const group = store.groupByThread(threadId);
    const incident: Incident = {
      kind: input.kind,
      bot,
      threadId,
      title: task?.title ?? null,
      room: group?.name ?? null,
      detail: redactSecretsInText(input.detail),
    };
    const count = incidentLedger.note(threadId);
    if (count.muted) return;
    const alreadyNotified = input.notified === true || input.kind === "could-not-start" || input.kind === "routine-failed";
    const report = (): void => { if (!alreadyNotified) tellThePerson(bot, threadId, incidentChip(incident, deps.threadLanguage?.(threadId))); };
    if (group) return report();
    const answered = store.activePath(threadId).findLast((line) => line.role === "user")?.text ?? "";
    if (input.kind !== "failed" || answered.startsWith(RETRY_LEAD) || !count.mayRetry || !retriesTeammateThread(input.detail, input.facts)) return report();
    const failedAt = Date.now();
    schedule(() => {
      if (!store.bot(bot.id) || !store.taskByThread(bot.id, threadId)) return;
      if (store.activePath(threadId).some((line) => line.role === "user" && line.at > failedAt)) return report();
      retryThread({ bot, threadId, unattended: true }).catch(report);
    });
  }

  // Advisory: a delivery fault is logged and never reaches the gate, the turn fold or the caller's own outcome.
  function reportEscalation(input: {
    kind: EscalationKind; bot: BotRecord; threadId: string; gate: string; reason: string; alreadyNotified: boolean;
  }): EscalationOutcome {
    if (!deps.escalationsEnabled()) return "off";
    try {
      const { bot, threadId } = input;
      if (deps.quietThread?.(bot.id, threadId)) return "skipped";
      if (input.kind === "needs-input" && deps.assignerOf(threadId)) return "skipped";
      const task = store.taskByThread(bot.id, threadId);
      const group = store.groupByThread(threadId);
      const escalation: Escalation = {
        kind: input.kind,
        bot,
        threadId,
        title: task?.title ?? null,
        room: group?.name ?? null,
        gate: input.gate,
        reason: redactSecretsInText(input.reason),
      };
      if (escalationLedger.note(threadId).muted) return "muted";
      if (!input.alreadyNotified) tellThePerson(bot, threadId, escalationChip(escalation));
      return "person";
    } catch (error) {
      console.warn(`escalation for thread ${input.threadId} not delivered: ${error instanceof Error ? error.message : String(error)}`);
      return "failed";
    }
  }

  return { reportIncident, reportEscalation, retryRefusal, retryThread };
}
