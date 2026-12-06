import { randomUUID } from "node:crypto";
import { GROUP_CONTEXT_MESSAGES } from "./room-transcript.ts";
import { serverLine } from "../server-lines.ts";
import { stopWordPlacement } from "../room-holds.ts";
import { roomTurnNarrationIds } from "../room-reply.ts";
import type { ResolvedSender, WireGroup } from "../../shared/wire.ts";
import type { AppConfig } from "../config.ts";
import type { UsageTrigger } from "../usage-ledger.ts";
import { GROUP_GOAL_WAIT_MAX_MS, runGoalRun, selectGroupGoalCoordinator } from "../group-goal-run.ts";
import type { GroupGoalRunStatus } from "../../shared/group-goal-run.ts";
import type { createGoalTurns } from "./goal-turns.ts";
import type { createGoalCards } from "./goal-cards.ts";
import type { PersonName, ReplyTarget } from "../replies.ts";
import type { ChannelQueueItem } from "../channel-queue.ts";
import type { ProviderRegistry } from "../harness/registry.ts";
import type { createRoomAccess } from "./room-access.ts";
import type { createRoomJobs } from "./room-jobs.ts";
import { mentionedBots, roomResponders } from "../store-rooms.ts";
import type { BotRecord, GroupRecord, Message, Store } from "../store.ts";
import { type createDecider, deciderReady } from "../decider/index.ts";
import { decideRoomResponder } from "../decider/room-routing.ts";
import { roomRoutingInput } from "./room-routing-input.ts";
import { extractTurnImages } from "../turn-images.ts";
import { generateThreadTitle, llmThreadTitlesEnabled } from "../thread-title-generate.ts";
import type { GroupMemberTurnOutcome, GroupTurnOperation, GroupTurnOrchestration } from "./group-member-turn.ts";

export type RoutedBy = NonNullable<Message["routedBy"]>;

type StartGroupTurnOptions = {
  threadId?: string;
  goalCoordinatorBotId?: string;
  goalRunId?: string; mentions?: string[];
  via?: "api";
  sender?: ResolvedSender;
  trigger?: UsageTrigger;
  queuedGroup?: ChannelQueueItem[];
};

export interface GroupTurnsDeps {
  beginGroupTurnOperation(groupId: string, threadId: string, botIds?: Iterable<string>): GroupTurnOperation;
  broadcast(payload: Record<string, unknown>, options?: { adminOnly?: boolean; }): void;
  cfg: AppConfig;
  decider: ReturnType<typeof createDecider>;
  finishGroupGoalRun(groupId: string, operation: GroupTurnOperation, status: Exclude<GroupGoalRunStatus, "working">, detail: string): void;
  finishGroupTurnOperation(groupId: string, operation: GroupTurnOperation): void;
  goalCards: ReturnType<typeof createGoalCards>;
  goalTurns: ReturnType<typeof createGoalTurns>;
  groupProviderHandshakeSettled(operation: GroupTurnOperation): void;
  groupProviderHandshakeStarted(operation: GroupTurnOperation): void;
  groupQueues: Map<string, Promise<void>>;
  groupSpeakers: Map<string, { botId: string; name: string; color: string; since?: number; }>;
  noteHeldSkip(groupId: string, threadId: string, bot: BotRecord, messageId: string | undefined): void;
  ownerName(): PersonName;
  publicGroupState(record: GroupRecord): WireGroup;
  registry: ProviderRegistry;
  roomHeld(group: GroupRecord | null | undefined, botId: string): boolean;
  roomJobs: ReturnType<typeof createRoomJobs>;
  roomSetupPending: ReturnType<typeof createRoomAccess>["roomSetupPending"];
  routedRoomReplies: Map<string, { botId: string; routedBy: RoutedBy; }>;
  runGroupMemberTurn(groupId: string, threadId: string, botId: string, hop: number, spoken?: Set<string> | undefined, cardContinuation?: string | undefined, onDispatchError?: ((message: string) => void) | undefined, isCancelled?: (() => boolean) | undefined, onProviderHandshakeStarted?: (() => void) | undefined, onProviderHandshakeSettled?: (() => void) | undefined, skillAuthoringClaim?: { claimed: boolean; } | undefined, orchestration?: GroupTurnOrchestration | undefined, operation?: GroupTurnOperation | undefined, setupRetry?: number | undefined): Promise<boolean>;
  store: Store;
  threadLanguage(threadId: string): string | undefined;
  turnTriggers: Map<string, UsageTrigger>;
  updateGroupGoalRunProgress(operation: GroupTurnOperation, detail: string): void;
  waitForChatRoomMember(operation: GroupTurnOperation, threadId: string, bot: BotRecord): Promise<"run" | "skip" | "stop">;
  waitForGroupMemberBot(bot: BotRecord, operation: GroupTurnOperation, onWaiting: (detail: string) => void): Promise<("cancelled" | "ready" | "unavailable" | "timed_out")>;
}

export function createGroupTurns(deps: GroupTurnsDeps) {
  const {
    beginGroupTurnOperation, broadcast, cfg, decider, finishGroupGoalRun, finishGroupTurnOperation, goalCards, goalTurns,
    groupProviderHandshakeSettled, groupProviderHandshakeStarted, groupQueues, groupSpeakers, noteHeldSkip, ownerName, publicGroupState, registry,
    roomHeld, roomJobs, roomSetupPending, routedRoomReplies, runGroupMemberTurn, store, threadLanguage, turnTriggers, updateGroupGoalRunProgress,
    waitForChatRoomMember, waitForGroupMemberBot,
  } = deps;

  async function runGroupGoalStep(args: {
    groupId: string;
    threadId: string;
    bot: BotRecord;
    operation: GroupTurnOperation;
    skillAuthoringClaim: { claimed: boolean };
    coordinator: boolean;
    instructions: string;
  }): Promise<{ ran: boolean; replyText: string; outcome?: GroupMemberTurnOutcome; stopReason?: string | null }> {
    const run = args.operation.goalRun;
    if (!run || args.operation.cancelled || run.turnCount >= run.maxTurns) {
      return { ran: false, replyText: "" };
    }
    for (;;) {
      const availability = await waitForGroupMemberBot(args.bot, args.operation, (detail) => {
        updateGroupGoalRunProgress(args.operation, `${detail} This goal will continue when they are available.`);
      });
      if (availability === "cancelled") return { ran: false, replyText: "", outcome: "cancelled" };
      if (availability === "unavailable") {
        return { ran: false, replyText: "", outcome: "unavailable", stopReason: `${args.bot.name} is no longer available` };
      }
      if (availability === "timed_out") {
        const minutes = Math.max(1, Math.round(GROUP_GOAL_WAIT_MAX_MS / 60_000));
        return {
          ran: false,
          replyText: "",
          outcome: "busy",
          stopReason: `${args.bot.name} stayed busy in another conversation for ${minutes} minute${minutes === 1 ? "" : "s"}`,
        };
      }
      if (run.turnCount >= run.maxTurns) return { ran: false, replyText: "" };

      const result: GroupTurnOrchestration["result"] = {};
      let claimed = false;
      const coordinatorTurn = args.coordinator ? goalTurns.begin(args.threadId) : undefined;
      try {
        const ran = await runGroupMemberTurn(
          args.groupId,
          args.threadId,
          args.bot.id,
          run.turnCount === 0 ? 0 : 1,
          new Set(),
          undefined,
          undefined,
          () => args.operation.cancelled,
          () => groupProviderHandshakeStarted(args.operation),
          () => groupProviderHandshakeSettled(args.operation),
          args.skillAuthoringClaim,
          {
            systemInstructions: args.instructions,
            followMentions: false,
            result,
            goalRunId: run.runId,
            onClaimed: () => {
              if (claimed) return;
              claimed = true;
              run.turnCount += 1;
              args.operation.botIds.add(args.bot.id);
              updateGroupGoalRunProgress(
                args.operation,
                `${args.bot.name} is working on team turn ${run.turnCount} of ${run.maxTurns}.`,
              );
            },
            onTurnStarted: (turnId) => {
              if (coordinatorTurn && !coordinatorTurn.turnId) coordinatorTurn.turnId = turnId;
            },
          },
        );
        // Busy here is a lost claim race, so retry in-step; a parked member is deliberately not retried.
        if (result.outcome === "busy") continue;
        return {
          ran,
          replyText: result.replyText ?? "",
          outcome: result.outcome,
          stopReason: result.stopReason,
        };
      } finally {
          // An idle waiter must never redirect the bot's Stop button away from unrelated direct work.
        args.operation.botIds.delete(args.bot.id);
        if (coordinatorTurn) goalTurns.end(args.threadId, coordinatorTurn, result.outcome);
      }
    }
  }

  async function runGroupGoalOperation(args: {
    groupId: string;
    threadId: string;
    coordinator: BotRecord;
    members: BotRecord[];
    operation: GroupTurnOperation;
  }): Promise<void> {
    const run = args.operation.goalRun;
    if (!run) return;
    const skillAuthoringClaim = { claimed: false };
    await runGoalRun({
      run,
      coordinator: args.coordinator,
      members: args.members,
      cancelled: () => args.operation.cancelled,
      current: (botId) => store.bot(botId) ?? undefined,
      step: (bot, coordinator, instructions) => runGroupGoalStep({ ...args, bot, skillAuthoringClaim, coordinator, instructions }),
      finish: (status, detail) => finishGroupGoalRun(args.groupId, args.operation, status, detail),
      progress: (detail) => updateGroupGoalRunProgress(args.operation, detail),
      note: (text) => store.appendMessage(args.threadId, {
        role: "bot",
        kind: "activity",
        from: { botId: args.coordinator.id, name: args.coordinator.name, color: args.coordinator.color },
        tool: { name: text, ok: false },
      }),
    });
  }

  function startGroupTurn(
    groupId: string,
    text: string,
    replyTo?: ReplyTarget,
    sendId?: string,
    channelMode: "chat" | "goal" = "chat",
    queueId?: string,
    options: StartGroupTurnOptions = {},
  ) {
    const group = store.group(groupId);
    if (!group) throw Object.assign(new Error("no such group"), { status: 404 });
    if (roomSetupPending(group)) {
      throw Object.assign(new Error("finish room setup before sending the first message"), { status: 409 });
    }
    const threadId = options.threadId ?? group.threadId;
    const ownsThread = group.dm
      ? group.threadId === threadId
      : Boolean(store.groupTaskByThread(group.id, threadId));
    if (!ownsThread) {
      throw Object.assign(new Error("no such room task"), { status: 404 });
    }
    const members = group.memberIds
      .map((id) => store.bot(id))
      .filter((bot): bot is NonNullable<typeof bot> => Boolean(bot));
    const availableMembers = members.filter((member) => !member.hidden);
    const isHeld = (member: { id: string }) => roomHeld(group, member.id);
    const routableMembers = availableMembers.filter((member) => !isHeld(member));
    const requestedGoalCoordinator = options.goalCoordinatorBotId
      ? availableMembers.find((member) => member.id === options.goalCoordinatorBotId)
      : undefined;
    if (options.goalCoordinatorBotId && (channelMode !== "goal" || !requestedGoalCoordinator)) {
      throw Object.assign(new Error("the selected goal coordinator is not an active room member"), { status: 409 });
    }
    // Read the room before this message is appended just below.
    const replyBot = !group.dm && channelMode === "chat" && group.defaultResponder.kind === "auto" && replyTo?.role === "bot" ? routableMembers.find((member) => member.id === replyTo.from?.botId) : undefined;
    const autoCandidate = !replyBot && !group.dm && channelMode === "chat" && group.defaultResponder.kind === "auto" && deciderReady(cfg, "roomRouting");
    const historyBeforeSend = autoCandidate
      ? (() => {
          const before = store.messagesFor(threadId);
          const narration = roomTurnNarrationIds(before);
          return before.filter((m) => m.kind === "text" && m.text && !narration.has(m.id)).slice(-GROUP_CONTEXT_MESSAGES);
        })()
      : [];
    const queuedGroup = options.queuedGroup;
    const message = queuedGroup && queuedGroup.length > 0
      ? (() => {
          for (const item of queuedGroup.slice(0, -1)) {
            store.appendMessage(threadId, {
              role: "user",
              kind: "text",
              text: item.text,
              replyToId: item.replyToId,
              reaction: item.reaction,
              sendId: item.sendId,
              channelMode: item.mode,
              queueId: item.id,
              via: item.via,
              sender: item.sender,
            });
          }
          const last = queuedGroup[queuedGroup.length - 1]!;
          return store.appendMessage(threadId, {
            role: "user",
            kind: "text",
            text: last.text,
            replyToId: replyTo?.id,
            reaction: last.reaction,
            sendId: last.sendId,
            channelMode: last.mode,
            queueId: last.id,
            via: last.via,
            sender: last.sender,
          });
        })()
      : store.appendMessage(threadId, {
          role: "user",
          kind: "text",
          text,
          replyToId: replyTo?.id,
          reaction: replyTo?.reactedWith,
          sendId,
          channelMode,
          queueId,
          via: options.via,
          sender: options.sender,
        });
    if (options.trigger) turnTriggers.set(threadId, options.trigger);
    const titled = group.dm ? null : store.titleGroupTaskFromFirstMessage(group.id, text, threadId);
    const snippet = titled?.title;

    const archived = members.filter((member) => member.hidden);
    const mentionedArchived = mentionedBots(text, archived.map(({ name }) => ({ name })))[0];
    if (mentionedArchived) {
      store.appendMessage(threadId, {
        role: "bot",
        kind: "activity",
        tool: {
          name: serverLine(threadLanguage(threadId), "server.rooms.archived", { bot: mentionedArchived.name }),
          ok: false,
        },
      });
    }
    let responders = roomResponders(text, members, replyBot ? { kind: "member", botId: replyBot.id } : group.defaultResponder, options.mentions);
    if (!group.dm) {
      const addressed = stopWordPlacement(text) === "adjacent" ? undefined : message.id;
      for (const held of responders.filter(isHeld)) noteHeldSkip(group.id, threadId, held, addressed);
      responders = responders.filter((responder) => !isHeld(responder));
    }
    const explicitlyMentionedLead = roomResponders(text, routableMembers, { kind: "mentions" }, options.mentions)[0];
    const goalCoordinator = channelMode === "goal"
      ? requestedGoalCoordinator ?? explicitlyMentionedLead ?? selectGroupGoalCoordinator(routableMembers, group.defaultResponder)
      : null;
    if (!responders.length && group.dm) {
      const lastSpeakerId = [...store.messagesFor(threadId)]
        .reverse()
        .find((msg) => msg.kind === "text" && msg.from)?.from?.botId;
      const last = availableMembers.find((b) => b.id === lastSpeakerId) ?? availableMembers[0];
      responders = last ? [last] : [];
    }
    // Auto's responders are a fallback until the decision model answers; the append and the return stay synchronous.
    const autoRoute = autoCandidate && !goalCoordinator && routableMembers.length > 1 &&
      roomResponders(text, availableMembers, { kind: "mentions" }, options.mentions).length === 0;

    if (!responders.length && !goalCoordinator && !autoRoute) {
      const defaultArchivedId = group.defaultResponder.kind === "member" ? group.defaultResponder.botId : undefined;
      const defaultArchived = archived.find((member) => member.id === defaultArchivedId);
      let unavailableMessage: string | undefined;
      if (!mentionedArchived && !availableMembers.length) {
        unavailableMessage = serverLine(threadLanguage(threadId), "server.rooms.noneActive");
      } else if (!mentionedArchived && defaultArchived) {
        unavailableMessage = serverLine(threadLanguage(threadId), "server.rooms.archived", { bot: defaultArchived.name });
      }
      if (unavailableMessage) {
        store.appendMessage(threadId, {
          role: "bot",
          kind: "activity",
          tool: { name: unavailableMessage, ok: false },
        });
      }
      return message;
    }

    const titleText = extractTurnImages(text).text;
    const startTitle = (titleBot: (typeof members)[number]) => {
      const titleInstance = registry.get(titleBot.modelSelection.instanceId);
      // An engine the organisation disallows never receives the text, even for a title.
      if (titled && snippet && titleText.trim() && llmThreadTitlesEnabled(cfg) && titleInstance?.generateText) {
        void generateThreadTitle(titleInstance, titleText)
          .then((title) => {
            if (title) store.retitleGroupTask(group.id, threadId, snippet, title);
          })
          .catch(() => undefined);
      }
    };
    if (!autoRoute) startTitle(goalCoordinator ?? responders[0]!);

    const operation = beginGroupTurnOperation(
      groupId,
      threadId,
      goalCoordinator || autoRoute ? [] : responders.map((responder) => responder.id),
    );
    // Only a person's own chat line; ownerTurnRefusal still proves it is the owner's.
    if (!goalCoordinator && message.role === "user" && !message.via && (!options.trigger || options.trigger.kind === "user" || options.trigger.kind === "owner")) {
      operation.requestMessageId = message.id;
    }
    const routing = autoRoute
      ? decideRoomResponder(decider, roomRoutingInput(group.name, text, routableMembers, historyBeforeSend, ownerName(), options.sender), {
          signal: operation.cancellation.signal,
        })
      : null;
    if (queuedGroup && queuedGroup.length > 0) {
      operation.queuedQueueIds = queuedGroup.map((item) => item.id);
    }
    if (goalCoordinator) {
      operation.goalRun = goalCards.start(threadId, goalCoordinator, text, options.goalRunId?.trim() || `goal-${Date.now().toString(36)}-${randomUUID()}`);
    }
    const prev = groupQueues.get(threadId) ?? Promise.resolve();
    const next = prev.then(async () => {
      if (operation.cancelled) return;
      const speaker = groupSpeakers.get(threadId);
      if (speaker) {
        const owner = store.bot(speaker.botId);
        store.appendMessage(threadId, {
          role: "bot",
          kind: "activity",
          tool: { name: owner ? serverLine(threadLanguage(threadId), "server.rooms.stillStopping", { bot: owner.name }) : serverLine(threadLanguage(threadId), "server.rooms.someoneStillStopping"), ok: false },
        });
        return;
      }
      if (goalCoordinator) {
        await runGroupGoalOperation({ groupId, threadId, coordinator: goalCoordinator, members, operation });
      } else {
        let round = responders;
        let routedBy: RoutedBy | undefined;
        if (routing) {
          const route = await routing;
          if (operation.cancelled) return;
          const picked = route.kind === "member" ? routableMembers.filter((member) => member.id === route.botId)
            : route.kind === "everyone" ? routableMembers
              : [];
          if (picked.length && route.kind !== "fallback") {
            round = picked;
            routedBy = { provider: route.provider, probability: Math.round(route.probability * 100) / 100 };
          }
          for (const responder of round) operation.botIds.add(responder.id);
          if (round[0]) startTitle(round[0]);
        }
        const spoken = new Set<string>();
        const skillAuthoringClaim = { claimed: false };
        if (round.length > 1) operation.line = { pending: round.map(responder => responder.id) };
        const advanceLine = (current: string | undefined) => {
          const room = roomJobs.advanceRound(operation, current, spoken) ? store.group(groupId) : undefined;
          if (room) broadcast({ kind: "group", group: publicGroupState(room) });
        };
        advanceLine(undefined);
        for (const responder of round) {
          if (operation.cancelled) break;
          if (spoken.has(responder.id)) continue;
          const verdict = await waitForChatRoomMember(operation, threadId, responder);
          if (verdict === "stop") break;
          if (verdict === "skip") { spoken.add(responder.id); advanceLine(undefined); continue; }
          const stamp = routedBy ? { botId: responder.id, routedBy } : undefined;
          if (stamp) routedRoomReplies.set(threadId, stamp);
          advanceLine(responder.id);
          let proceed: boolean;
          try {
            proceed = await runGroupMemberTurn(
              groupId,
              threadId,
              responder.id,
              0,
              spoken,
              undefined,
              undefined,
              () => operation.cancelled,
              () => groupProviderHandshakeStarted(operation),
              () => groupProviderHandshakeSettled(operation),
              skillAuthoringClaim,
              undefined,
              operation,
            );
          } finally {
            if (stamp && routedRoomReplies.get(threadId) === stamp) routedRoomReplies.delete(threadId);
          }
          if (!proceed) break;
        }
      }
    });
    const tracked = next.finally(() => finishGroupTurnOperation(groupId, operation));
    groupQueues.set(threadId, tracked.catch(() => {}));
    return message;
  }

  return { startGroupTurn };
}
