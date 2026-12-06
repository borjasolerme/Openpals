import type { createSignInSettle } from "./sign-in-settle.ts";
import type { createPersonStop } from "./person-stop.ts";
import type { DirectSendInput, DirectSendReceipt } from "../direct-send.ts";
import type { ResolvedSender } from "../../shared/wire.ts";
import { type AppConfig, DATA_DIR } from "../config.ts";
import type { UsageTrigger } from "../usage-ledger.ts";
import { assertWithinBudget } from "../spend.ts";
import type { SteerOutcome } from "../contracts.ts";
import { cancelledChatFollowup } from "../message-db.ts";
import { type PersonName, promptWithReply, type ReplyTarget } from "../replies.ts";
import type { DataContext } from "../data-context.ts";
import { promptWithDataContext } from "../../shared/data-context.ts";
import { admit } from "../admission.ts";
import { queuedSteeredMessage, queueSteeredMessage } from "../steer-queue.ts";
import { acceptedSendMatch, sendFingerprint, type SendSequencer } from "../send-idempotency.ts";
import type { ProviderRegistry } from "../harness/registry.ts";
import type { SelectableInstance } from "../default-model-selection.ts";
import type { createLineLabels } from "./line-labels.ts";
import type { BotRecord, Message, Store } from "../store.ts";
import { spokenLineFields } from "../live-call-record.ts";
import type { Handoffs } from "../delta-context.ts";
import { extractTurnImages } from "../turn-images.ts";
import type { createPersonFirst } from "./person-first.ts";
import type { Surface } from "../surface.ts";

export class DirectSendRefused extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === "string" ? body.error : "send refused");
    this.status = status;
    this.body = body;
  }
}

export interface DirectSendsDeps {
  cfg: AppConfig;
  clearUnattended(threadId: string): void;
  computerSelectionTurns: Map<string, { generation: string; botId: string; source: Message; text: string; dataContext?: DataContext; mounted?: Surface; selected?: Surface; previousSurface?: Surface; }>;
  enginesRead(): Promise<void> | null;
  engineSteersImages(instance: ReturnType<ProviderRegistry["get"]> | undefined): boolean;
  handoffs: Handoffs;
  ownerName(): PersonName;
  personFirst: ReturnType<typeof createPersonFirst>;
  personPrompt: ReturnType<typeof createLineLabels>["personPrompt"];
  refreshUnsetModelSelections(instances?: readonly SelectableInstance[], read?: number): Promise<void>;
  registry: ProviderRegistry;
  restartForPerson: ReturnType<typeof createPersonStop>["restartForPerson"];
  runningTurnInstance(bot: BotRecord | null | undefined, threadId: string): ReturnType<ProviderRegistry["get"]>;
  sendSequencer: SendSequencer;
  signInSettle(): ReturnType<typeof createSignInSettle>;
  startOrQueueDirectMessage(botId: string, threadId: string, text: string, replyTo?: ReplyTarget, sendId?: string, sender?: ResolvedSender, trigger?: UsageTrigger, via?: "call", callId?: string, dataContext?: DataContext, app?: { context?: string; fromApp?: Message["fromApp"]; pointed?: Message["pointed"]; }, mentions?: string[]): Promise<{ ok: true; queued: true; queueId: string; threadId: string; reason: ("capacity" | "group-turn") | undefined; message?: undefined; } | { ok: true; threadId: string; message: Message; queued?: undefined; queueId?: undefined; reason?: undefined; }>;
  stopOnTypedCommand: ReturnType<typeof createPersonStop>["stopOnTypedCommand"];
  store: Store;
}

export function createDirectSends(deps: DirectSendsDeps) {
  const {
    cfg, clearUnattended, computerSelectionTurns, engineSteersImages, handoffs, ownerName, personFirst, personPrompt, refreshUnsetModelSelections,
    registry, restartForPerson, runningTurnInstance, sendSequencer, startOrQueueDirectMessage, stopOnTypedCommand, store,
  } = deps;

  function directSendRefusal(botId: string, threadId: string): DirectSendRefused | null {
    try {
      assertWithinBudget(cfg, DATA_DIR);
    } catch (error) {
      return new DirectSendRefused(409, { error: error instanceof Error ? error.message : String(error), code: "spend_cap" });
    }
    if (!store.taskByThread(botId, threadId)) {
      return new DirectSendRefused(409, { error: "the bot switched tasks before it could receive the message" });
    }
    return null;
  }

  async function acceptDirectSend(
    input: DirectSendInput,
    guardedStart?: (currentAtStart: BotRecord) => Promise<DirectSendReceipt>,
  ): Promise<DirectSendReceipt> {
    const { botId, threadId, text, sendId, replyTo, sender, trigger, via, callId, dataContext, personPresent, app, followUp, mentions } = input;
    const refused = directSendRefusal(botId, threadId);
    if (refused) throw refused;
    return sendSequencer.run(
      sendId ? `bot:${botId}:${threadId}:${sendId}` : undefined,
      sendFingerprint(text, replyTo?.id),
      async (): Promise<DirectSendReceipt> => {
        if (sendId) {
          if (cancelledChatFollowup("bot", botId, threadId, sendId)) {
            throw Object.assign(new Error("this queued sendId was cancelled; send a new message to try again"), { status: 409 });
          }
          const accepted = acceptedSendMatch(store.messagesFor(threadId), sendId, text, replyTo?.id);
          if (accepted.kind === "conflict") {
            throw Object.assign(new Error("sendId already belongs to another message"), { status: 409 });
          }
          if (accepted.kind === "match") {
            const canonical = {
              ok: true as const,
              threadId,
              message: accepted.message,
            };
            return accepted.message.steered
              ? { ...canonical, steered: true as const }
              : canonical;
          }
          const queued = queuedSteeredMessage(botId, threadId, sendId);
          if (queued) {
            if (queued.text !== text || queued.replyToId !== replyTo?.id) {
              throw Object.assign(new Error("sendId already belongs to another message"), { status: 409 });
            }
            return { ok: true as const, queued: true as const, queueId: queued.id, threadId, reason: queued.reason };
          }
        }

        // Provider discovery yields, probes afresh for an engine installed or signed in since, and reads a thread's own model's engines at start before it may give way; the transcript reservation after these checks must stay synchronous.
        const ownModel = store.taskByThread(botId, threadId)?.modelSelection, ownModelRead = ownModel && registry.engineRead(ownModel.instanceId, store.bot(botId)?.modelSelection.instanceId);
        if (ownModelRead) await ownModelRead;
        const profile = store.bot(botId);
        if (profile && ((!profile.modelSelection.instanceId && !profile.modelSelection.model))) {
          if (deps.enginesRead()) await deps.enginesRead();
          registry.forgetSnapshots(); await refreshUnsetModelSelections();
        }
        const currentAtStart = store.projectBotForTask(botId, threadId);
        if (!currentAtStart) throw Object.assign(new Error("no such bot"), { status: 404 });
        if (!store.taskByThread(currentAtStart.id, threadId)) {
          throw Object.assign(new Error("the target task no longer exists"), { status: 409 });
        }

        if (guardedStart) return guardedStart(currentAtStart);

        const typedStop = await stopOnTypedCommand({ botId, threadId, text, trigger, personPresent, fromApp: Boolean(app), busy: currentAtStart.busy === true, row: { replyToId: replyTo?.id, sendId, sender, ...spokenLineFields(via, callId) } });
        if (typedStop) return typedStop;
        if (currentAtStart.busy) {
          const personsOwn = personPresent && !app && (trigger.kind === "user" || trigger.kind === "owner"), queuedPrompt = (app?.context ?? "") + personPrompt(threadId, sender, promptWithReply(promptWithDataContext(text, dataContext), replyTo, ownerName()));
          const instance = runningTurnInstance(currentAtStart, threadId);
          let steered: SteerOutcome = "refused";
          const steerInput = extractTurnImages(text);
          const carriesImages = steerInput.images.length > 0;
          const steerTarget = handoffs.current(threadId);
          const busyAdmission = admit("direct-busy", {
            carriesImages,
            engineCanSteerImages: engineSteersImages(instance),
            pendingComputerSelection: Boolean(computerSelectionTurns.get(threadId)?.selected),
            engineCanSteer: Boolean(instance?.adapter.capabilities.queueing && instance.adapter.steer),
            followUp,
          });
          // A chosen wait (queue, or restart's Stop) is never cut short by person-first.
          const chose = busyAdmission.action === "queue" ? busyAdmission.chose : undefined;
          if (busyAdmission.action === "steer" && instance?.adapter.steer) {
            const prompt = (app?.context ?? "") + personPrompt(threadId, sender, promptWithReply(promptWithDataContext(steerInput.text, dataContext), replyTo, ownerName()));
            steered = await (steerInput.images.length > 0
              ? instance.adapter.steer(threadId, prompt, steerInput.images)
              : instance.adapter.steer(threadId, prompt))
              .catch((): SteerOutcome => "indeterminate");
          }
          // steer() awaits the adapter: re-check ownership before appending, or a late acknowledgement writes into a task the bot no longer owns.
          const current = store.projectBotForTask(botId, threadId);
          if (!current) throw Object.assign(new Error("no such bot"), { status: 404 });
          if (!store.taskByThread(botId, threadId)) {
            throw Object.assign(new Error("the target task no longer exists"), { status: 409 });
          }
          const delivered = steered !== "refused";
          if (delivered) {
            if (steered === "steered" && !current.busy) {
              throw Object.assign(
                new Error("the running turn ended before the steered message could be recorded"),
                { status: 409 },
              );
            }
            // "indeterminate" is recorded too: the words may already be in a turn, and a resend could run them twice.
            if (personPresent) clearUnattended(threadId);
            const message = store.appendMessage(threadId, {
              role: "user",
              kind: "text",
              text,
              replyToId: replyTo?.id,
              sendId,
              ...(dataContext ? { dataContext } : {}), ...(app?.fromApp ? { fromApp: app.fromApp } : {}),
              steered: true,
              sender,
              ...spokenLineFields(via, callId),
            });
            store.setTaskAskedAt(botId, threadId, message.at);
            handoffs.steered(threadId, steerTarget, instance?.instanceId, message.id);
            deps.signInSettle().answerInChat(botId, threadId);
            if (personsOwn) personFirst.wait(threadId, { requeue: (note) => void queueSteeredMessage(current.id, threadId, text, { prompt: note ? `${queuedPrompt}\n\n${note}` : queuedPrompt, rowId: message.id, first: true, queuedAt: message.at, replyToId: replyTo?.id, dataContext, sender, trigger, via, callId, mentions }) });
            return { ok: true as const, steered: true as const, threadId, message };
          }
          if (!current.busy) {
            return startOrQueueDirectMessage(botId, threadId, text, replyTo, sendId, sender, trigger, via, callId, dataContext, app, mentions);
          }
          const queued = queueSteeredMessage(current.id, threadId, text, {
            replyToId: replyTo?.id,
            sendId,
            dataContext, fromApp: app?.fromApp, mentions,
            prompt: queuedPrompt,
            sender,
            trigger,
            via,
            callId,
            first: personsOwn || chose === "restart",
          });
          if (personsOwn && !chose) personFirst.wait(threadId, {});
          if (chose === "restart") await restartForPerson(botId, threadId, trigger);
          return { ok: true as const, queued: true as const, queueId: queued.id, threadId };
        }
        return startOrQueueDirectMessage(botId, threadId, text, replyTo, sendId, sender, trigger, via, callId, dataContext, app, mentions);
      },
    );
  }

  return { directSendRefusal, acceptDirectSend };
}
