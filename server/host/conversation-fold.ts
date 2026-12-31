import { compactionReading, knownContextWindow } from "../context-budget.ts";
import type { RoomContextTracker } from "../room-context.ts";
import type { createRoomSessions } from "./room-sessions.ts";
import type { Coordinator } from "../coordinator.ts";
import { turnWaitedOnPerson, type UnansweredApprovals } from "../waiting-on-person.ts";
import type { createPersonWaits } from "./person-waits.ts";
import type { createAskCards } from "./ask-cards.ts";
import type { createQuestionRouting } from "./question-routing.ts";
import { failedTurnTool } from "../../shared/failed-turn.ts";
import { assistantTranscript, errorTranscript } from "../../shared/client-cancel.ts";
import { type PersonStops, stoppedTurnRow } from "../person-stops.ts";
import type { createRoomTurnLevels } from "../room-turn-level.ts";
import type { createPersonLanguages } from "./person-languages.ts";
import { serverLine } from "../server-lines.ts";
import { approvalHeldNote, approvalHeldReason, autoVerdict, deliverFullAccessApproval, undeliveredApprovalTool } from "../auto-approve.ts";
import { readsOwnFiles } from "../own-file-reads.ts";
import { denyAtSafetyFloor, heldAtSafetyFloor } from "../safety-floor-gate.ts";
import { commandAllowlistCandidate, type CommandAllowlistStore } from "../command-allowlist.ts";
import { providerMcpTool, providerToolAllowKey, savedToolGrant } from "../provider-tool-allow.ts";
import type { CommandAllowlistCandidate } from "../../shared/command-allowlist.ts";
import { appendDecision } from "../decision-log.ts";
import { deleteAttachment, saveImage } from "../attachments.ts";
import type { QuickModelFallback } from "../quick-model-fallback.ts";
import type { createSavedSteps } from "../saved-steps/saved-steps.ts";
import { landTurnFiles, settleParkedFiles, takeParkedFiles } from "./turn-attachments.ts";
import type { WireGroup } from "../../shared/wire.ts";
import { isPersistentQuestionCard, shouldSettleRequestCard } from "../../shared/ask-question.ts";
import { type AppConfig, DATA_DIR } from "../config.ts";
import { flushUsageLedger, type UsageRow, type UsageTrigger } from "../usage-ledger.ts";
import type { GroupUsageReader } from "../group-thread-usage.ts";
import { buildMentionNotification, buildNotification, type Notification, unaskedBotThread } from "../notify.ts";
import type { McpServerSpec, ProviderInstance, RequestOutcome, RuntimeEvent } from "../contracts.ts";
import { failedTurnKind } from "../drivers/engine-errors.ts";
import { RETRY_MAX_ATTEMPTS } from "../drivers/retry.ts";
import type { createQuotaSwitchHost } from "./quota-switch.ts";
import { decodeGeneratedImage } from "../generated-image.ts";
import type { createMcpServersHost } from "./mcp-servers-host.ts";
import { type createLimitTakeover, signedOutStop } from "./limit-takeover.ts";
import { mcpToolProblem } from "../mcp-failure.ts";
import { groupGoalCompletionTurnId, hasGoalEnvelope, parseGroupGoalDecision, visibleCoordinatorText } from "../group-goal-run.ts";
import type { createGoalTurns } from "./goal-turns.ts";
import { escalationsSwitchedOn, NEEDS_INPUT_GATE } from "../escalations.ts";
import type { createTeammateNotices } from "./teammate-notices.ts";
import { needsInputQuestion } from "../runtime-coordinator.ts";
import type { DataContext } from "../data-context.ts";
import type { createDoneNotice } from "../done-notice.ts";
import { publicReplyEvent } from "../harness/public-reply.ts";
import type { ProviderRegistry } from "../harness/registry.ts";
import { mcpReconnectLine, retryBrokeredMcp } from "../bot-box/broker-mcp.ts";
import type { createSetupRecovery } from "./setup-recovered.ts";
import type { createLiveApprovalMode } from "./live-approval.ts";
import type { WorkOrigin } from "../peer-provenance.ts";
import type { BotRecord, GroupRecord, Message, Store } from "../store.ts";
import { narrateTool } from "../tts/speech-text.ts";
import type { TurnStops } from "../turn-outcome.ts";
import type { Handoffs } from "../delta-context.ts";
import type { TurnWatchdog } from "../turn-watchdog.ts";
import type { TurnOwner } from "../turn-resources.ts";
import { redactSecretsInText, scrubHeldSecrets } from "../redact.ts";
import type { RoutineManager, RoutineRun, RoutineRunTrigger } from "../routines.ts";
import { screenSurfaceForTool, screenTouchingTool } from "../screen-frame-gate.ts";
import { type createAutomationReports, routineRunNeedsReview } from "../automation-reports.ts";
import type { createRoutineReads } from "./routine-reads.ts";
import { shrinkScreenshot, TOOL_SCREENSHOT_PREFIX } from "../tool-screenshots.ts";
import type { LimitResetClock } from "../limit-resets.ts";
import { bridgedToolTitle } from "../agents-bridge-switch.ts";
import type { TurnKind } from "../agents-turn.ts";
import type { LazyClaimTable } from "../lazy-computer-claims.ts";
import type { Surface } from "../surface.ts";
import type { RetiredTurnRegistry } from "../turn-dispatch-guard.ts";
import { clearInternalTurn, isInternalTurn } from "../internal-turns.ts";

export interface ConversationFoldDeps {
  activeGroupSpeaker(groupId: string): { botId: string; name: string; color: string; } | undefined;
  activeRoutineRunForThread(threadId: string): RoutineRun | null;
  answerRequest(threadId: string, instanceId: string, requestId: string, behavior: "allow" | "deny" | "answer", message?: string, decidedFor?: { id: string; name: string; }, always?: boolean, rememberCommand?: boolean): Promise<RequestOutcome>;
  askCards: ReturnType<typeof createAskCards>;
  askMessageByRequest: Map<string, string>;
  automationReports: ReturnType<typeof createAutomationReports>;
  bookTurnUsage(row: Omit<UsageRow, "at" | "costSource">, tokensReported?: boolean, notificationThreadId?: string): void;
  botForThread(botId: string, threadId: string): BotRecord | null;
  broadcast(payload: Record<string, unknown>, options?: { adminOnly?: boolean; }): void;
  cfg: AppConfig;
  commandAllowlist: CommandAllowlistStore;
  computerSelectionTurns: Map<string, { generation: string; botId: string; source: Message; text: string; dataContext?: DataContext; mounted?: Surface; selected?: Surface; previousSurface?: Surface; }>;
  continueComputerSelection(threadId: string, generation: string | undefined, succeeded: boolean): boolean;
  coordinator: Coordinator;
  directRequestOwners: Map<string, { generation: string; messageId?: string; generations: Set<string>; turnId: string | null; stopped?: boolean; automation?: RoutineRunTrigger; origin?: WorkOrigin; personLine?: true; kind?: TurnKind; gmailDrafts?: Set<string>; }>;
  directTurnBots: Map<string, BotRecord>;
  directTurnDispatchClaims: { get(threadId: string): { id: string } | undefined };
  directTurnGenerationByThread: Map<string, string>;
  doneNotice: ReturnType<typeof createDoneNotice>;
  drainQueuedSends(): void;
  engineMcpServers(bot: BotRecord): Record<string, McpServerSpec>;
  finalScreenFrame(_botId: string, threadId: string): Promise<{ png: string; mime: string } | null>;
  goalTurns: ReturnType<typeof createGoalTurns>;
  groupSpeakers: Map<string, { botId: string; name: string; color: string; since?: number; }>;
  groupUsageReader: GroupUsageReader;
  handoffs(): Handoffs;
  isUnattended(botId?: string | null, threadId?: string): boolean;
  lastReply: Map<string, string>;
  lazyClaims: LazyClaimTable;
  limitClock(): LimitResetClock;
  limitTakeover(): ReturnType<typeof createLimitTakeover>;
  liveApprovalMode: ReturnType<typeof createLiveApprovalMode>;
  liveTurnByThread: Map<string, string>;
  mcpServersHost: ReturnType<typeof createMcpServersHost>;
  nativeReviewNoticed: Set<string>;
  notify(notification: Notification | null, _how?: { routine?: boolean; }): void;
  pendingCommandRules: Map<string, { botId: string; candidate: CommandAllowlistCandidate; }>;
  personLanguages: ReturnType<typeof createPersonLanguages>;
  personStops: PersonStops;
  personWaits: ReturnType<typeof createPersonWaits>;
  pokeScreenPoller(threadId: string, touches: boolean, surface?: "browser" | "computer"): void;
  providerLabel(provider: string): string;
  publicGroupState(record: GroupRecord): WireGroup;
  questionRouting: ReturnType<typeof createQuestionRouting>;
  quickFallback: QuickModelFallback;
  quotaSwitch(): ReturnType<typeof createQuotaSwitchHost>["quotaSwitch"];
  registry: ProviderRegistry;
  releaseTurnResources(owner: TurnOwner | undefined): void;
  reportEscalation: ReturnType<typeof createTeammateNotices>["reportEscalation"];
  reportIncident: ReturnType<typeof createTeammateNotices>["reportIncident"];
  retiredProviderTurns: RetiredTurnRegistry;
  reviewAnswerThreads: Set<string>;
  roomMemberContexts: RoomContextTracker;
  roomSessions(): ReturnType<typeof createRoomSessions>;
  roomTurnLevels: ReturnType<typeof createRoomTurnLevels>;
  routedRoomReplies: Map<string, { botId: string; routedBy: NonNullable<Message["routedBy"]> }>;
  routineReads: ReturnType<typeof createRoutineReads>;
  routines(): RoutineManager | null;
  routineSourceOwner(run: Pick<RoutineRun, "botId" | "sourceThreadId" | "resultsThreadId">): { bot: BotRecord; group: undefined; threadId: string; } | { bot: BotRecord; group: GroupRecord; threadId: string; } | null;
  routineSourceThread(run: RoutineRun): string | null;
  runningTurnEngines: Map<string, ProviderInstance>;
  savedSteps: ReturnType<typeof createSavedSteps>;
  scheduleTurnDigest(input: { botId: string; botName: string; threadId: string; turnId: string; driverKind: string | undefined; instanceId?: string; reply: string; from?: Message["from"]; isCurrent: () => boolean; usage?: { input: number; output: number; cachedInput?: number; costUsd?: number | null; }; succeeded?: boolean; }): Promise<void>;
  SCREEN_SETTLE_TIMEOUT_MS(): number;
  screenPollers(): { has(threadId: string): boolean };
  sessionModelByThread: Map<string, string>;
  settleTrackedRequest(threadId: string, incoming?: ReadonlySet<string>): void;
  settlingResourceOwners: Map<string, string>;
  settlingTurns: Set<string>;
  setupRecovery: ReturnType<typeof createSetupRecovery>;
  shouldIgnoreProviderEvent(event: RuntimeEvent): boolean;
  stoppedTurns: Map<string, string | undefined>;
  store: Store;
  threadLanguage(threadId: string): string | undefined;
  toolMessageByItem: Map<string, string>;
  turnAttachmentKey(threadId: string, turnId?: string): string;
  turnAttachmentsByTurn: Map<string, ({ kind: "image"; path: string; mime: string; name?: string; fromTool?: true; source?: string; } | { kind: "file"; path: string; mime: string; name: string; source?: string; } | { kind: "audio"; path: string; mime: string; durationMs?: number; text?: string; })[]>;
  turnContext: Map<string, { tokens?: number; window?: number; }>;
  turnPromptBytes: Map<string, { stable: number; volatile: number; }>;
  turnResourceOwners: Map<string, TurnOwner>;
  turnStartedAt: Map<string, number>;
  turnStops: TurnStops;
  turnTriggers: Map<string, UsageTrigger>;
  turnUsage: Map<string, { input: number; output: number; cachedInput?: number; }>;
  unansweredApprovals: UnansweredApprovals;
  vpsThreadEnded(botId: string, threadId: string): void;
  watchdog: TurnWatchdog;
}

export function createConversationFold(deps: ConversationFoldDeps) {
  const {
    activeGroupSpeaker, activeRoutineRunForThread, answerRequest, askCards, askMessageByRequest, automationReports, bookTurnUsage, botForThread,
    broadcast, cfg, commandAllowlist, computerSelectionTurns, continueComputerSelection, coordinator, directRequestOwners, directTurnBots,
    directTurnDispatchClaims, directTurnGenerationByThread, doneNotice, drainQueuedSends, engineMcpServers, finalScreenFrame, goalTurns,
    groupSpeakers, groupUsageReader, isUnattended, lastReply, lazyClaims, liveApprovalMode, liveTurnByThread, mcpServersHost, nativeReviewNoticed,
    notify, pendingCommandRules, personLanguages, personStops, personWaits, pokeScreenPoller, providerLabel, publicGroupState, questionRouting,
    quickFallback, registry, releaseTurnResources, reportEscalation, reportIncident, retiredProviderTurns, reviewAnswerThreads, roomMemberContexts,
    roomTurnLevels, routedRoomReplies, routineReads, routineSourceOwner, routineSourceThread, runningTurnEngines, savedSteps, scheduleTurnDigest,
    sessionModelByThread, settleTrackedRequest, settlingResourceOwners, settlingTurns, setupRecovery, shouldIgnoreProviderEvent, stoppedTurns, store,
    threadLanguage, toolMessageByItem, turnAttachmentKey, turnAttachmentsByTurn, turnContext, turnPromptBytes, turnResourceOwners, turnStartedAt,
    turnStops, turnTriggers, turnUsage, unansweredApprovals, vpsThreadEnded, watchdog,
  } = deps;

  return (event: RuntimeEvent) => {
    if (shouldIgnoreProviderEvent(event)) return;
    if (event.type === "turn.completed" && !store.botByThread(event.threadId)) lazyClaims.delete(event.threadId);
    const ambiguousCoordinatorText = !event.turnId && goalTurns.count(event.threadId) > 1;
    const goalCoordinatorTurn = goalTurns.forEvent(event);
    const completedTurnId = event.type === "turn.completed"
      ? groupGoalCompletionTurnId(event.turnId, goalCoordinatorTurn?.turnId)
      : event.turnId;
    if (goalCoordinatorTurn?.discard && retiredProviderTurns.has(event.turnId)) {
      goalTurns.remove(event.threadId, goalCoordinatorTurn);
      return;
    }
    // Buffer the whole provider turn: a model can split the private envelope across items, so item-by-item sanitizing would leak it.
    if (
      event.type === "item.completed" &&
      event.itemType === "assistant_text" &&
      (goalCoordinatorTurn || ambiguousCoordinatorText)
    ) {
      if (goalCoordinatorTurn && !goalCoordinatorTurn.discard) goalCoordinatorTurn.assistantItems.push(event.text);
      return;
    }
    // A goal coordinator's artifacts are private too; never leak one into the public room.
    if (
      event.type === "item.completed" &&
      event.itemType === "assistant_image" &&
      (goalCoordinatorTurn || ambiguousCoordinatorText)
    ) return;
    if (
      event.type === "content.delta" &&
      event.streamKind === "assistant_text" &&
      (goalCoordinatorTurn || ambiguousCoordinatorText)
    ) return;
    const coordinatorVisibleText = goalCoordinatorTurn && !goalCoordinatorTurn.discard && event.type === "turn.completed"
      ? parseGroupGoalDecision(goalCoordinatorTurn.assistantItems.join("\n")).visibleText
      : "";
    if (goalCoordinatorTurn && event.type === "turn.completed") {
      goalTurns.remove(event.threadId, goalCoordinatorTurn);
    }
    if (coordinatorVisibleText) {
      const publicAssistantEvent: RuntimeEvent = {
        ...event,
        eventId: `${event.eventId}-goal-text`,
        type: "item.completed",
        itemType: "assistant_text",
        text: redactSecretsInText(coordinatorVisibleText),
      };
      broadcast({ kind: "runtime", event: publicAssistantEvent });
    }
    const privateImageEvent = event.type === "item.completed" && event.itemType === "assistant_image";
    if (!privateImageEvent) {
      // Exact executable input is internal; the bus's persistence redactor does not scrub the live event.
      const publicEvent = event.type === "request.opened" ? { ...event, command: undefined, commandLine: undefined, reads: undefined } : publicReplyEvent(event, groupSpeakers.get(event.threadId)?.botId);
      broadcast({ kind: "runtime", event: publicEvent });
    }
    const routineRun = privateImageEvent ? null : (deps.routines()?.handleRuntimeEvent(event) ?? null);
    const replayed = savedSteps.dispatch.answering(event); deps.limitClock().noteRuntimeEvent(replayed ? undefined : runningTurnEngines.get(event.threadId)?.instanceId, event);
    const ownerBot = store.botByThread(event.threadId); // A quick route's model is the one this turn ran on, so its holds and its working turns are that model's.
    const bot = ownerBot ? botForThread(ownerBot.id, event.threadId) ?? undefined : undefined; if (bot && !replayed) deps.limitTakeover().noteRuntimeEvent(bot.id, { ...bot.modelSelection, model: quickFallback.routedModel(event.threadId) ?? bot.modelSelection.model }, event);
    const group = bot ? undefined : store.groupByThread(event.threadId);
    if (!bot && !group) return;
    const speaker = group ? groupSpeakers.get(event.threadId) : undefined;

    const pushMessage = (m: Omit<Message, "id" | "at">) => {
      const owner = bot ? directRequestOwners.get(event.threadId) : undefined;
      const proven = owner?.messageId && !owner.stopped && owner.generation === directTurnGenerationByThread.get(event.threadId) &&
        owner.turnId && (!event.turnId || event.turnId === owner.turnId);
      const routed = group && m.role === "bot" && m.kind === "text" ? routedRoomReplies.get(event.threadId) : undefined;
      const routedBy = routed && speaker && routed.botId === speaker.botId ? routed.routedBy : undefined;
      if (routedBy) routedRoomReplies.delete(event.threadId);
      const message = store.appendMessage(event.threadId, group && m.role === "bot" ? { ...m, from: speaker, ...(routedBy ? { routedBy } : {}) }
        : proven ? { ...m, requestMessageId: owner.messageId } : m);
      return message;
    };
    // A client abort sometimes arrives as assistant text or runtime.error: one stopped row, no half reply (a person's Stop keeps what was said). One turn can emit both.
    const pushStoppedTurn = (turnId: string | undefined) => {
      const byPerson = personStops.stopped(event.threadId, turnId);
      if (!byPerson) lastReply.delete(event.threadId);
      stoppedTurns.set(event.threadId, turnId ?? liveTurnByThread.get(event.threadId));
      const row = stoppedTurnRow(store.messagesFor(event.threadId), turnId, byPerson);
      if (row) pushMessage(row);
    };
    const pushAssistantText = (text: string, turnId: string | undefined) => {
      const spoken = assistantTranscript(text);
      if (spoken.kind === "stopped") {
        pushStoppedTurn(turnId);
        return;
      }
      pushMessage({ role: "bot", kind: "text", text: spoken.text, turnId, ...(event.type === "item.completed" && event.itemId ? { itemId: event.itemId } : {}) });
      lastReply.set(event.threadId, spoken.text);
    };
    const landParkedFiles = () => {
      const { files, strays } = takeParkedFiles(turnAttachmentsByTurn, event.threadId, event.turnId);
      if (strays.length) console.warn(`[turn-files] thread=${event.threadId} turn=${event.turnId ?? "none"} took files parked under ${strays.join(", ")}`);
      const { land, discard } = settleParkedFiles(files, redactSecretsInText);
      for (const file of discard) deleteAttachment(file.path);
      landTurnFiles(store, { threadId: event.threadId, turnId: completedTurnId, ...(speaker ? { from: speaker } : {}) }, land, pushMessage);
    };

    if (coordinatorVisibleText) pushAssistantText(coordinatorVisibleText, completedTurnId);
    if (bot) deps.handoffs().onEvent(event); else deps.roomSessions().onEvent(event);

    if (event.turnId) liveTurnByThread.set(event.threadId, event.turnId);
    const requestOwner = bot ? directRequestOwners.get(event.threadId) : undefined;
    if (requestOwner && event.turnId && !requestOwner.turnId && event.type === "turn.started" &&
        directTurnDispatchClaims.get(event.threadId)?.id === requestOwner.generation) requestOwner.turnId = event.turnId;
    const liveTurnId = event.turnId ?? liveTurnByThread.get(event.threadId);
    switch (event.type) {
      case "turn.started":
        turnStartedAt.set(event.threadId, Date.now());
        // A stop that never saw its turn.completed must not pass for this turn.
        stoppedTurns.delete(event.threadId); personStops.turnStarted(event.threadId, event.turnId);
        break;
      case "session.started":
        if (bot && event.sessionId && event.providerInstanceId) {
          store.setResumeCursor(bot.id, event.providerInstanceId, event.sessionId, event.threadId);
        }
        if (typeof event.model === "string" && event.model) sessionModelByThread.set(event.threadId, event.model); if (bot && event.mcpFailed?.length) mcpServersHost.health.engineFailed(bot.id, event.mcpFailed); const reconnecting = event.mcpFailed?.length && (bot ?? speaker) ? retryBrokeredMcp({ botId: bot?.id ?? speaker!.botId, threadId: event.threadId }, event.mcpFailed) : []; if (reconnecting.length) pushMessage({ role: "bot", kind: "activity", tool: { name: mcpReconnectLine(reconnecting, threadLanguage(event.threadId)), ok: false } });
        break;
      case "item.completed":
        if (event.itemType === "assistant_text") {
          const shown = hasGoalEnvelope(event.text) ? visibleCoordinatorText(event.text) : event.text; if (shown) pushAssistantText(shown, event.turnId);
        } else if (event.itemType === "assistant_image") {
          try {
            const decoded = decodeGeneratedImage(event.data);
            // A tool's screenshot is kept smaller and expires on its own; an image the bot made is kept as it is.
            const kept = event.fromTool ? shrinkScreenshot(decoded.bytes, decoded.mime) : null;
            const saved = kept
              ? saveImage(kept.bytes, kept.mime, undefined, { namePrefix: TOOL_SCREENSHOT_PREFIX })
              : saveImage(decoded.bytes, decoded.mime);
            const key = turnAttachmentKey(event.threadId, event.turnId);
            const current = turnAttachmentsByTurn.get(key) ?? [];
            current.push({ kind: "image", path: saved.path, mime: saved.mime, ...(event.fromTool ? { fromTool: true as const } : {}) });
            turnAttachmentsByTurn.set(key, current);
          } catch (error) {
            pushMessage({
              role: "bot",
              kind: "activity",
              tool: {
                name: `generated image could not be attached — ${error instanceof Error ? error.message : "invalid image"}`.slice(0, 160),
                ok: false,
              },
            });
          }
        } else if (event.itemType === "tool" && event.itemId) {
          const itemKey = `${event.threadId}:${event.itemId}`;
          const messageId = toolMessageByItem.get(itemKey);
          let toolName = "tool";
          if (messageId) {
            // The whole tool object is replaced, so carry `spoken` across.
            const existing = store.messagesFor(event.threadId).find((m) => m.id === messageId)?.tool;
            toolName = existing?.name ?? "tool";
            store.patchMessage(event.threadId, messageId, {
              tool: { ...existing, name: toolName, ok: event.ok, output: event.output === undefined ? undefined : scrubHeldSecrets(event.output), ...mcpToolProblem(toolName, event.ok, event.output, Object.keys(cfg.mcpServers ?? {}), threadLanguage(event.threadId)) },
            });
            toolMessageByItem.delete(itemKey);
          }
          // Only computer tools change the screen, and each capture competes with the agent for the Boat's command endpoint.
          if (bot) {
            const touches = screenTouchingTool(toolName);
            const surface = screenSurfaceForTool(toolName);
            if (touches || /computer|screenshot|click|type_text|press_key|scroll|open_url|wait_for|browser_/i.test(toolName)) {
              pokeScreenPoller(event.threadId, touches, surface);
            }
          }
        }
        break;
      case "item.started":
        if (event.itemType === "tool") {
          const name = bridgedToolTitle(event.threadId, event.title ?? "tool", event.input);
          const message = pushMessage({
            role: "bot",
            kind: "activity",
            tool: { name, spoken: narrateTool(name) ?? undefined, ...(event.step ? { step: event.step } : {}), summary: event.summary, input: event.input === undefined ? undefined : scrubHeldSecrets(event.input), itemId: event.itemId ?? event.eventId },
            turnId: liveTurnId,
          });
          if (event.itemId) toolMessageByItem.set(`${event.threadId}:${event.itemId}`, message.id);
        }
        break;
      case "request.opened": {
        // A provider can repeat an ask it already showed (a broker reconnect, a re-delivered event); the live card answers it.
        if (event.requestId && askMessageByRequest.has(`${event.threadId}:${event.requestId}`)) break;
        // A structured ask is a question whatever channel carried it, and no approval mode answers a question for the person (at Full access one nobody is there for is not asked).
        const permission = event.requestType === "permission" && !event.questions?.length;
        // The provider's own mode already ran; only Full access, an exact saved command or an exact remembered MCP read tool answers here.
        const asker = bot ?? (speaker ? store.bot(speaker.botId) : undefined);
        if (asker && routineReads.fence.answers(event, asker, pushMessage)) break;
        const unattended = permission && asker && event.requestId ? isUnattended(asker.id, event.threadId) : false;
        const ownApprovalMode = (who: BotRecord) => liveApprovalMode(who, event.threadId, isInternalTurn(event.threadId));
        const effectiveApprovalMode = !asker ? "ask"
          : group && speaker?.botId === asker.id ? roomTurnLevels.forRequest(event.threadId, asker.id, () => ownApprovalMode(asker))
            : ownApprovalMode(asker);
        const notAsked = !permission && asker && event.requestId ? questionRouting.notAsked({ botId: asker.id, threadId: event.threadId, level: effectiveApprovalMode, question: event.summary }) : undefined;
        if (notAsked !== undefined && asker && event.requestId) { void answerRequest(event.threadId, event.providerInstanceId ?? asker.modelSelection.instanceId, event.requestId, "answer", notAsked); pushMessage({ role: "bot", kind: "activity", tool: { name: serverLine(personLanguages.forLine(undefined), "server.questions.notAsked", { question: event.summary.slice(0, 160) }), ok: true } }); break; }
        // Shell descriptors are distinct from computer/MCP permissions: a local desktop must not disable an exact shell grant.
        const command = permission && asker && event.requestId && !event.requiresExplicitApproval && event.command
          ? commandAllowlistCandidate({ ...event.command, providerInstanceId: event.providerInstanceId ?? asker.modelSelection.instanceId })
          : null;
        // Bound to provider and server config, so a switch or edit invalidates the grant; built-in or spoofed server names never get a durable key.
        const providerInstanceId = asker ? event.providerInstanceId ?? asker.modelSelection.instanceId : "";
        const providerTool = permission && asker && event.requestId && !event.requiresExplicitApproval
          ? providerMcpTool(event.tool)
          : null;
        const configuredMcp = providerTool && asker ? engineMcpServers(asker)[providerTool.server] : undefined;
        const toolAllowKey = configuredMcp === undefined
          ? null
          : providerToolAllowKey(providerInstanceId, event.tool, configuredMcp);
        const verdict = permission && asker && event.requestId
          ? heldAtSafetyFloor(event, autoVerdict(effectiveApprovalMode, event.tool, {
            requiresExplicitApproval: event.requiresExplicitApproval,
            commandAllowed: Boolean(command && commandAllowlist.matches(asker.id, command)),
            toolAllowed: savedToolGrant(toolAllowKey, asker.alwaysAllow, store.bot(asker.id)?.alwaysAllow), ownFilesRead: readsOwnFiles(DATA_DIR, asker.id, event),
          }))
          : null;
        // Claude accepts --permission-mode auto for any model but silently starts in Manual where auto is unavailable (Haiku 4.5, Sonnet 4.5, an org that disabled it).
        if (
          permission &&
          asker &&
          event.nativeReview === "inactive" &&
          effectiveApprovalMode === "auto" &&
          !nativeReviewNoticed.has(event.threadId)
        ) {
          nativeReviewNoticed.add(event.threadId);
          const model = sessionModelByThread.get(event.threadId);
          pushMessage({
            role: "bot",
            kind: "activity",
            tool: {
              name: `Approve for me: ${providerLabel(event.provider)}'s automatic reviewer is not available${model ? ` for ${model}` : ""}, so this bot asks before each action. Choose a model it supports, or Full access, to stop the prompts.`,
              ok: true,
            },
          });
        }
        if (verdict?.approve && asker && event.requestId) {
          const settled = verdict.approve;
          const instanceId = event.providerInstanceId ?? asker.modelSelection.instanceId; const running = runningTurnEngines.get(event.threadId);
          const instance = running?.instanceId === instanceId ? running : registry.get(instanceId);
          const requestId = event.requestId;
          const { tool, summary } = event;
          const sourceGeneration = directTurnGenerationByThread.get(event.threadId);
          const sourceSpeaker = groupSpeakers.get(event.threadId);
          const isCurrent = () => !shouldIgnoreProviderEvent(event) && (
            (sourceGeneration !== undefined && directTurnGenerationByThread.get(event.threadId) === sourceGeneration) ||
            (sourceSpeaker !== undefined && groupSpeakers.get(event.threadId) === sourceSpeaker)
          );
          // Security: a never-list command is denied in place of any automatic allow.
          if (denyAtSafetyFloor({ event, requestId, bot: asker, adapter: instance?.adapter, isCurrent, say: pushMessage,
            release: () => watchdog.setWaitingOnHuman(event.threadId, false) })) break;
          // The chip is written only AFTER the provider takes the answer.
          void (async () => {
            const outcome = await deliverFullAccessApproval(instance?.adapter, event.threadId, requestId, event.turnId, isCurrent);
            if (!isCurrent()) return;
            if (outcome !== "allowed-once") {
              watchdog.setWaitingOnHuman(event.threadId, false);
              if (outcome !== "unavailable") pushMessage({ role: "bot", kind: "activity", tool: undeliveredApprovalTool(outcome, verdict.source) });
              return;
            }
            pushMessage({
              role: "bot",
              kind: "activity",
              tool: { name: `${settled}: ${summary.slice(0, 120)}`, ok: true },
            });
            // Log only once the provider has actually taken the answer.
            appendDecision(DATA_DIR, {
              threadId: event.threadId,
              requestId,
              botId: asker.id,
              botName: asker.name,
              tool,
              summary,
              decision: "auto-approved",
              source: verdict.source,
              rule: verdict.source === "tool-allowlist" ? toolAllowKey ?? undefined : undefined,
            });
          })().catch(() => {
            // Never crash or manufacture a new permission request after the provider took our answer.
            console.error("[approval] Could not record the provider approval result.");
          });
          break;
        }
        const heldContext = { source: verdict?.source, permission };
        const questions = event.questions?.length ? event.questions : undefined;
        const message = pushMessage({
          role: "bot",
          kind: "options",
          card: {
            title:
              permission && event.approvalScope === "local-computer"
                ? "Local computer approval"
                : permission
                  ? "Approval needed"
                  : "Your bot has a question",
            subtitle: event.summary,
            options: event.choices?.length ? event.choices : permission ? ["Allow", "Deny"] : [],
            requestId: event.requestId,
            requestType: permission ? "permission" : "question",
            tool: permission ? event.tool : undefined,
            questionRequest: questions
              ? { version: 1, questions, ...(event.origin === "output" ? { origin: "output" as const } : {}) }
              : undefined,
            commandAllowlist: command ?? undefined,
            allowKey: toolAllowKey ?? undefined,
            allowSession: permission && event.allowSession && !event.requiresExplicitApproval ? true : undefined,
            held: approvalHeldReason(heldContext),
            heldCode: approvalHeldNote(heldContext),
            approvalScope: event.approvalScope,
          },
        });
        if (event.requestId) { askMessageByRequest.set(`${event.threadId}:${event.requestId}`, message.id); if (!permission && asker) askCards.askedAgain(event.threadId, event.requestId, asker.id); }
        if (command && asker && event.requestId) pendingCommandRules.set(`${event.threadId}:${event.requestId}`, { botId: asker.id, candidate: command });
        appendDecision(DATA_DIR, {
          threadId: event.threadId,
          requestId: event.requestId,
          botId: asker?.id,
          botName: asker?.name,
          tool: event.tool,
          summary: event.summary,
          decision: "card-shown",
          source: !permission ? "question" : verdict ? verdict.source : "no-grant",
          origin: !permission && event.origin === "output" ? "output" : undefined,
          unattended: unattended || undefined,
        });
        if (asker) {
          const card = store.messagesFor(event.threadId).find((candidate) => candidate.id === message.id)?.card;
          if (card && !card.answered) {
            if (bot) store.setTaskActivity(bot.id, event.threadId, "waiting-on-you");
            else if (asker.busy) store.setActivity(asker.id, "waiting-on-you");
            if (event.requestId) askCards.showWaitingOnPersonChip(event.threadId, event.requestId, asker, permission ? "approval" : "answer");
            const notificationBot = (routineRun && routineSourceOwner(routineRun)?.bot) || asker;
            notify(buildNotification(
              permission ? "approval" : "question",
              notificationBot,
              (routineRun && routineSourceThread(routineRun)) || event.threadId,
              routineRun?.attention ? `${routineRun.routineName}: ${routineRun.attention}` : event.summary,
            ), routineRun ? { routine: true } : undefined);
          }
        }
        break;
      }
      case "request.resolved": {
        if (event.requestId) pendingCommandRules.delete(`${event.threadId}:${event.requestId}`);
        if (event.requestId) askCards.settleWaitingOnPersonChips(event.threadId, event);
        const waiting = bot ?? (speaker ? store.bot(speaker.botId) : undefined);
        if (bot && turnWaitedOnPerson(store.taskByThread(bot.id, event.threadId))) {
          store.setTaskActivity(bot.id, event.threadId, "working");
        } else if (!bot && turnWaitedOnPerson(waiting)) store.setActivity(waiting.id, "working");
        const messageId = event.requestId ? askMessageByRequest.get(`${event.threadId}:${event.requestId}`) : null;
        if (messageId) {
          const existing = store.messagesFor(event.threadId).find((m) => m.id === messageId);
          if (existing?.card && !existing.card.answered) {
            if (existing.card.requestType === "permission") {
              if (event.source === "timeout") unansweredApprovals.record(event.threadId, event.turnId, existing.card.tool, existing.card.subtitle);
              else if (event.source !== "system" && event.source !== "unavailable") unansweredApprovals.answered(event.threadId, event.turnId, existing.card.tool, existing.card.subtitle);
            }
            if (shouldSettleRequestCard(existing.card, event.source)) {
              store.patchMessage(event.threadId, messageId, {
                card: {
                  ...existing.card,
                  answered: event.behavior,
                  dismissed: isPersistentQuestionCard(existing.card) ? false : event.source !== "user",
                  ...(event.source === "timeout" && !isPersistentQuestionCard(existing.card) ? { expired: true } : {}),
                },
              });
            }
          }
          if (event.requestId) askMessageByRequest.delete(`${event.threadId}:${event.requestId}`);
        }
        break;
      }
      case "turn.retrying":
        pushMessage({
          role: "bot",
          kind: "activity",
          tool: { name: `retrying — attempt ${event.attempt + 1}/${RETRY_MAX_ATTEMPTS} in ${Math.round(event.delayMs / 1000)}s — ${event.reason}`, ok: true },
        });
        break;
      case "context.compacted": pushMessage({ role: "bot", kind: "compaction", engineCompaction: true }); break;
      case "runtime.notice":
        pushMessage({ role: "bot", kind: "activity", tool: { name: `notice: ${event.message.slice(0, 240)}`, ok: true } });
        break;
      case "runtime.error":
        // A turn the person stopped ends quietly, whatever error the stop cut it short with.
        if (errorTranscript(event.message).kind === "stopped" || personStops.stopped(event.threadId, event.turnId)) {
          pushStoppedTurn(event.turnId);
          break;
        }
        landParkedFiles(); // above the failure row, which stays the last, retryable line
        pushMessage({ role: "bot", kind: "activity", tool: failedTurnTool(event.message, { ...event, kind: failedTurnKind(event.message, event) }) });
        if (event.setup && bot) { store.setTaskActivity(bot.id, event.threadId, "dead"); setupRecovery.failed(bot.id, event.threadId); }
        break;
      case "thread.token-usage.updated":
        turnUsage.set(event.threadId, { input: event.input, output: event.output, cachedInput: event.cachedInput });
        if (event.contextTokens !== undefined || event.contextWindow !== undefined) {
          turnContext.set(event.threadId, { tokens: event.contextTokens, window: event.contextWindow });
        }
        break;
      case "turn.completed": {
        askCards.settleWaitingOnPersonChips(event.threadId);
        const internal = isInternalTurn(event.threadId);
        clearInternalTurn(event.threadId);
        const reviewAnswer = reviewAnswerThreads.delete(event.threadId);
        const stoppedTurnId = stoppedTurns.get(event.threadId);
        const clientStopped = personStops.stopped(event.threadId, completedTurnId) || (stoppedTurns.has(event.threadId)
          && (stoppedTurnId === undefined || completedTurnId === undefined || stoppedTurnId === completedTurnId));
        const stopped = event.stopReason === "interrupted" || clientStopped;
        landParkedFiles();
        if (completedTurnId) {
          const terminal = store.markTerminalAssistantMessage(event.threadId, completedTurnId);
          if (terminal) store.patchMessage(event.threadId, terminal.id, { turnSucceeded: event.ok });
          if (bot && event.ok) store.suggestTaskLink(bot.id, event.threadId, store.activePath(event.threadId)
            .filter((message) => message.role === "bot" && message.kind === "text" && message.turnId === completedTurnId)
            .map((message) => message.text ?? "").join("\n"));
        }
        const reply = lastReply.get(event.threadId) ?? "";
        if (personStops.stopped(event.threadId, completedTurnId)) pushStoppedTurn(completedTurnId);
        personStops.turnEnded(event.threadId, completedTurnId);
        lastReply.delete(event.threadId);
        stoppedTurns.delete(event.threadId);
        // Claude settles a lazy-claim interrupt as exit_before_result, not "interrupted": this generation's marker keeps it from reporting a second incident.
        const lazyClaimAlreadyReported = event.stopReason === "exit_before_result" &&
          turnResourceOwners.get(event.threadId)?.lazyClaimFailureReported === true;
        const computerParked = event.stopReason === "exit_before_result" &&
          turnResourceOwners.get(event.threadId)?.computerParkedOn !== undefined;
        const capContinues = !event.ok && turnStops.read(event.threadId, completedTurnId)?.handoffPath !== undefined;
        // Judged now: an assignment reports its own failure, and has ended by the time the thread settles.
        const failed = !event.ok && !stopped && !lazyClaimAlreadyReported && !computerParked && !capContinues && !routineRun && !activeRoutineRunForThread(event.threadId);
        const broken = failed && !coordinator.assignerOf(event.threadId) ? bot ?? (speaker ? store.bot(speaker.botId) : undefined) : undefined;
        const failureDetail = turnStops.failureCause(event) ?? "the run ended without a result";
        // Filed once the thread has settled, so a retry finds it free. A turn the person stopped is cancelled, whatever its engine said.
        const facts = { ...turnStops.read(event.threadId, event.turnId)?.flags, stopReason: directRequestOwners.get(event.threadId)?.stopped ? "cancelled" : event.stopReason };
        const held = facts.limit ?? (signedOutStop(facts.stopReason, failureDetail) ? "signed-out" as const : undefined); // a limit or a sign-out: one incident a stretch, the person told by its own notice
        const fileIncident = () => { if (broken && (!held || deps.limitTakeover().firstIncident(broken.id, broken.modelSelection, held, facts.limitResetsAt))) reportIncident({ kind: "failed", bot: broken, threadId: event.threadId, detail: failureDetail, facts, notified: Boolean(held) }); };
        if (failed && bot) void deps.quotaSwitch().turnFailed(bot, event, internal);
        else if (bot && event.ok) { deps.quotaSwitch().turnSucceeded(bot, event.threadId); setupRecovery.succeeded(bot.id, event.threadId, { replayed, stopped }); }
        const question = bot && event.ok && !stopped && completedTurnId && !routineRun && escalationsSwitchedOn(cfg) ? needsInputQuestion(store.activePath(event.threadId)
          .findLast((message) => message.role === "bot" && message.kind === "text" && message.turnId === completedTurnId)?.text ?? "") : undefined;
        if (bot && question !== undefined) reportEscalation({ kind: "needs-input", bot, threadId: event.threadId, gate: NEEDS_INPUT_GATE, reason: question, alreadyNotified: false });
        if (bot && event.ok && !stopped && completedTurnId && !routineRun && !coordinator.assignerOf(event.threadId)) askCards.ownQuestion(bot.id, event.threadId, completedTurnId);
        const lastReported = turnUsage.get(event.threadId);
        turnUsage.delete(event.threadId);
        const lastContext = turnContext.get(event.threadId);
        turnContext.delete(event.threadId);
        if (bot) {
          const resourceOwner = turnResourceOwners.get(event.threadId);
          const generation = directTurnGenerationByThread.get(event.threadId);
          const isCurrent = () => directTurnGenerationByThread.get(event.threadId) === generation &&
            Boolean(store.taskByThread(bot.id, event.threadId));
          const settleDirectTurn = (resumeQueued = false) => {
            settlingTurns.delete(event.threadId);
            // A stale capture must never release a replacement generation's computer or busy state.
            const ownsResources = resourceOwner &&
              turnResourceOwners.get(event.threadId)?.generation === resourceOwner.generation;
            if (ownsResources) {
              vpsThreadEnded(bot.id, event.threadId);
              lazyClaims.delete(event.threadId);
            }
            releaseTurnResources(resourceOwner);
            if (!isCurrent()) return;
            if (store.taskByThread(bot.id, event.threadId)?.activity !== "dead") {
              store.setTaskActivity(bot.id, event.threadId, resourceOwner?.computerParkedOn !== undefined ? "parked.computer" : "idle");
            }
            directTurnBots.delete(event.threadId);
            if (continueComputerSelection(event.threadId, generation, event.ok)) return;
            // An asynchronous screenshot finishes after the bus subscribers that normally drain have run.
            if (resumeQueued) {
              drainQueuedSends();
            }
            settleTrackedRequest(event.threadId);
          };
          const tokens = event.usage ?? lastReported;
          const routedModel = quickFallback.routedModel(event.threadId);
          const turnSelection = store.taskByThread(bot.id, event.threadId)?.modelSelection ?? bot.modelSelection;
          const contextModel = routedModel ?? turnSelection.model;
          const catalog = registry.get(event.providerInstanceId ?? turnSelection.instanceId)?.models;
          store.addTaskUsage(bot.id, event.threadId, {
            input: tokens?.input,
            output: tokens?.output,
            cachedInput: tokens?.cachedInput,
            costUsd: event.cost ?? null,
            context: { tokens: lastContext?.tokens, window: lastContext?.window ?? knownContextWindow(contextModel, catalog) },
          });
          const settledTask = store.taskByThread(bot.id, event.threadId);
          const selection = settledTask?.modelSelection ?? bot.modelSelection;
          // A provider that omitted a context measurement must not reuse a stale reading from another model or a pre-compaction session.
          const measuredSelection = directTurnBots.get(event.threadId)?.modelSelection ?? selection;
          store.patchTask(bot.id, event.threadId, { lastContextModel: Number.isFinite(lastContext?.tokens) && (lastContext?.tokens ?? 0) > 0
            ? `${measuredSelection.instanceId}:${routedModel ?? measuredSelection.model}` : undefined });
          const promptBytes = turnPromptBytes.get(event.threadId);
          turnPromptBytes.delete(event.threadId);
          bookTurnUsage({
            botId: bot.id,
            botName: bot.name,
            threadId: event.threadId,
            instanceId: selection.instanceId,
            driverKind: registry.get(selection.instanceId)?.driverKind ?? "unknown",
            model: routedModel ?? selection.model,
            input: tokens?.input ?? 0,
            output: tokens?.output ?? 0,
            ...(typeof tokens?.cachedInput === "number" ? { cachedInput: tokens.cachedInput } : {}),
            ...(promptBytes ? { promptBytes } : {}),
            costUsd: event.cost ?? null,
            trigger: routineRun
              ? { kind: "routine", routineId: routineRun.routineId, label: routineRun.routineName, runId: routineRun.id }
              : internal
                ? { kind: "bot", ...(settledTask?.openedBy?.botId ? { botId: settledTask.openedBy.botId } : {}) }
                : turnTriggers.get(event.threadId) ?? { kind: "owner" },
          });
          const digestSettled = completedTurnId ? scheduleTurnDigest({
              botId: bot.id,
              botName: bot.name,
              threadId: event.threadId,
              turnId: completedTurnId,
              succeeded: event.ok,
              driverKind: registry.get(selection.instanceId)?.driverKind,
              instanceId: selection.instanceId,
              reply,
              isCurrent,
              ...(tokens ? { usage: { input: tokens.input ?? 0, output: tokens.output ?? 0, ...(typeof tokens.cachedInput === "number" ? { cachedInput: tokens.cachedInput } : {}), costUsd: event.cost ?? null } } : {}),
            }) : Promise.resolve();
          if (resourceOwner) settlingResourceOwners.set(resourceOwner.threadId, resourceOwner.generation);
          settlingTurns.add(event.threadId);
          liveTurnByThread.delete(event.threadId);
          const routineReportThread = routineRun ? routineSourceThread(routineRun) : null;
          if (!routineReportThread && (!internal || reviewAnswer) && (!routineRun || routineRunNeedsReview(routineRun, reply) || personWaits.open(event.threadId))) store.patchTask(bot.id, event.threadId, { unread: true });
          if (routineRun && routineReportThread !== event.threadId) automationReports.runSettled(routineRun, completedTurnId);
          else if ((!routineRun || routineRun.status === "completed") && (!internal || reviewAnswer) && !unaskedBotThread(settledTask, store.activePath(event.threadId)) && !computerSelectionTurns.get(event.threadId)?.selected && doneNotice.atTurnEnd({ botId: bot.id, threadId: event.threadId, review: reviewAnswer, ok: event.ok, routine: Boolean(routineRun) }) === "notify" && !personWaits.atTurnEnd(event.threadId, reply)) {
            notify(buildNotification("done", bot, event.threadId, routineRun ? reply || routineRun.output || routineRun.routineName : reply, { avatarUrl: bot.avatarUrl }), routineRun ? { routine: true } : undefined);
          }
          if (deps.screenPollers().has(event.threadId)) {
            // Keep the thread busy until the final END-state capture: an accepted follow-up must not take the desktop first.
            const settleLeafId = store.activePath(event.threadId).at(-1)?.id;
            let timeout: ReturnType<typeof setTimeout>;
            const screenSettled = Promise.race([
              finalScreenFrame(bot.id, event.threadId),
              new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), deps.SCREEN_SETTLE_TIMEOUT_MS()); }),
            ]).then((frame) => {
              if (frame && isCurrent()) {
                store.insertMessageAfter(event.threadId, settleLeafId, { role: "bot", kind: "screen", png: frame.png, mime: frame.mime });
              }
            }).catch(() => {}).finally(() => {
              clearTimeout(timeout);
            });
            void Promise.all([screenSettled, digestSettled]).finally(() => settleDirectTurn(true)).finally(fileIncident);
          } else {
            void digestSettled.finally(() => settleDirectTurn(true)).finally(fileIncident);
          }
        } else if (group && speaker) {
          const tokens = event.usage ?? lastReported;
          const speakingBot = store.bot(speaker.botId);
          const selection = speakingBot?.modelSelection;
          roomMemberContexts.record(event.threadId, speaker.botId, compactionReading(registry.get(event.providerInstanceId ?? selection?.instanceId ?? "")?.adapter.capabilities, lastContext), selection?.model, selection && registry.get(selection.instanceId)?.models);
          const promptBytes = turnPromptBytes.get(event.threadId);
          turnPromptBytes.delete(event.threadId);
          bookTurnUsage({
            botId: speaker.botId, botName: speaker.name,
            threadId: event.threadId,
            instanceId: selection?.instanceId ?? "unknown",
            driverKind: (selection && registry.get(selection.instanceId)?.driverKind) ?? "unknown",
            model: selection?.model ?? "unknown",
            input: tokens?.input ?? 0,
            output: tokens?.output ?? 0,
            ...(typeof tokens?.cachedInput === "number" ? { cachedInput: tokens.cachedInput } : {}),
            ...(promptBytes ? { promptBytes } : {}),
            costUsd: event.cost ?? null,
            trigger: routineRun
              ? { kind: "routine", routineId: routineRun.routineId, label: routineRun.routineName, runId: routineRun.id }
              : turnTriggers.get(event.threadId) ?? { kind: "owner" },
          });
          void flushUsageLedger(DATA_DIR).then(() => {
            groupUsageReader.refresh();
            const current = store.group(group.id);
            if (current) broadcast({ kind: "group", group: publicGroupState(current) });
          }).catch(() => {});
          if (completedTurnId) {
            void scheduleTurnDigest({
              botId: speaker.botId, botName: speaker.name,
              threadId: event.threadId, turnId: completedTurnId,
              driverKind: selection && registry.get(selection.instanceId)?.driverKind,
              reply, from: speaker,
              isCurrent: () => store.groupByThread(event.threadId)?.id === group.id,
              usage: { input: tokens?.input ?? 0, output: tokens?.output ?? 0, costUsd: event.cost ?? null },
            });
          }
          liveTurnByThread.delete(event.threadId);
          if (event.ok && !stopped && speakingBot) notify(buildMentionNotification(store, speakingBot, group, { threadId: event.threadId, turnId: completedTurnId, reply, profileName: cfg.profile?.name }));
        }
        if (speaker) {
          releaseTurnResources(turnResourceOwners.get(event.threadId));
          groupSpeakers.delete(event.threadId);
          const remaining = group ? activeGroupSpeaker(group.id) : undefined;
          if (group) store.patchGroup(group.id, { busyBotId: remaining?.botId ?? null, unread: true });
          const speakingBot = store.bot(speaker.botId);
          if (speakingBot?.busy) store.setActivity(speakingBot.id, "idle");
        }
        if (!bot) fileIncident();
        break;
      }
    }
  };
}
