import type { AppConfig } from "../config.ts";
import type { ApprovalBus } from "../peer-approval.ts";
import type { EscalationKind } from "../escalations.ts";
import type { EscalationOutcome } from "../host/chief-notices.ts";
import type { HandoffOpener, RoomAddress } from "../coordinator.ts";
import type { InternalCapability } from "../internal-capability.ts";
import type { PhoneSecretSubmissionRegistry } from "../phone-secret.ts";
import type { RoomPostBudget } from "../room-post-budget.ts";
import type { RosterMember } from "../peer-roster.ts";
import type { SelectableInstance } from "../default-model-selection.ts";
import type { Store } from "../store.ts";
import type { TeamSetupRequestService } from "../team-setup-requests.ts";
import type { ThreadStarters } from "../thread-starters.ts";
import type { createDelegatedLevel } from "../host/delegated-level.ts";
import type { createOutsideLineage } from "../host/outside-lineage.ts";
import type { createQuestionRouting } from "../host/question-routing.ts";
import type { createRoomJobs } from "../host/room-jobs.ts";
import type { createTeammatePrompts } from "../host/teammate-prompts.ts";
import type { createTraceRecorder } from "../usage-trace/recorder.ts";
import { BOT_PROFILE_LIMITS } from "../../shared/bot-profile.ts";
import type { BotRecord, GroupRecord, Message } from "../store.ts";
import type { CoordinateBotsCall, Coordinator, HandoffOptions, HandoffView } from "../coordinator.ts";
import { DATA_DIR } from "../config.ts";
import type { ModelSelection } from "../contracts.ts";
import { type PeerDeliveryReceipt, peerDeliveryReceipt } from "../peer-delivery.ts";
import { RAISED_GATE } from "../escalations.ts";
import { type RoomPostAttempt, decideRoomPost, emptyRoomPostBudget } from "../room-post-budget.ts";
import { appendDecision } from "../decision-log.ts";
import { canManage, canReach, reachablePeers, resolveTeammate } from "../peer-roster.ts";
import { chiefLevel } from "../chief-level.ts";
import { coordinateTooLong } from "../too-long.ts";
import { createInternalEscalateRoutes } from "./internal-escalate.ts";
import { deciderReady } from "../decider/index.ts";
import { fitsOnOneLine } from "../bot-profile.ts";
import { inMyFolderCwd, validateBotCwd } from "../bot-cwd.ts";
import { maxConcurrentBotThreads } from "../bot-thread-limits.ts";
import { openRoomThread } from "../host/room-new-thread.ts";
import { outsideRoomNote, sentRow } from "../host/handoff-sent.ts";
import { peerApprovalFailure, requestPeerApproval } from "../peer-approval.ts";
import { personAsks as personAskAt } from "../thread-presence.ts";
import { randomUUID } from "node:crypto";
import { redactSecretsInText } from "../redact.ts";
import { roomPostRefusal } from "../same-name-mentions.ts";
import { selfThreadOpening, selfThreadRefusal } from "../host/self-threads.ts";
import { serverLine } from "../server-lines.ts";
import { workThreadFor } from "../host/work-thread.ts";
import { z } from "zod";
import { PASS, dispatchRoutes } from "./table.ts";
import type { InternalRouteHandler } from "./internal.ts";

const MAX_CREATED_BOTS_PER_TURN = 4;
const MAX_CREATED_BOT_INSTRUCTIONS = 4_000;
const MAX_ROOM_POSTS_PER_TURN = 3;
const ROOM_POST_MAX_CHARS = 4_000;

export interface InternalCoordinationRouteDeps {
  EXTERNAL_RUNTIME_GENERATION: string;
  MAX_THREADS_OPENED_PER_TURN: number;
  MAX_WORKSPACE_BOTS: number;
  approvalBus: ApprovalBus;
  approvalModeForTurn(bot: BotRecord, peerInitiated?: boolean, threadId?: string): "ask" | "edits" | "auto" | "full" | "custom";
  botNameClash: { warning: (name: string) => string | null; stop: () => void; };
  cfg: AppConfig;
  checkedModelSelection(raw: unknown, current?: { selection: ModelSelection; busy: boolean; } | undefined, requireAvailableModel?: boolean): { ok: true; selection: ModelSelection; } | { ok: false; status: number; error: string; };
  connectorThread(botId: string, threadId: string): { bot: BotRecord; group: undefined; } | { bot: BotRecord; group: GroupRecord; } | null;
  coordinator: Coordinator;
  createChannel(value: unknown): GroupRecord;
  defaultSelection(saved?: ModelSelection | null, instances?: readonly SelectableInstance[] | undefined): Promise<ModelSelection>;
  delegatedLevel: Pick<ReturnType<typeof createDelegatedLevel>, "apply">;
  handoffOpener(capability: Pick<InternalCapability, "threadId" | "botId" | "externalRuntime">, threadId: string): HandoffOpener | undefined;
  internalCapabilityIsActive(capability: InternalCapability): boolean;
  isUnattended(botId?: string | null | undefined, threadId?: string | undefined): boolean;
  lastHumanRoomMessageAt(group: GroupRecord): number | undefined;
  liveTurnByThread: Map<string, string>;
  outsideLineage: Pick<ReturnType<typeof createOutsideLineage>, "carry">;
  parentThreadModel(botId: string, parentThreadId: string): { modelSelection?: ModelSelection | undefined; approvalMode?: "ask" | undefined; };
  peerReviewRequired(bot: BotRecord, threadId: string): boolean;
  phoneSecretSubmissions: PhoneSecretSubmissionRegistry;
  questionRouting: Pick<ReturnType<typeof createQuestionRouting>, "answerForPerson" | "relay">;
  queuedStatus(node: HandoffView, showTitle?: ((threadId: string) => boolean) | undefined): string;
  refusedHandoffs: { settled(threadId: string, from: RosterMember, named: readonly string[], status: number): void; take(threadId: string): string | null; };
  reportEscalation(input: { kind: EscalationKind; bot: BotRecord; threadId: string; gate: string; reason: string; alreadyNotified: boolean; }): EscalationOutcome;
  retryThread(input: { chief: BotRecord; bot: BotRecord; threadId: string; unattended: boolean; note?: string | undefined; automatic?: true | undefined; }): Promise<void>;
  roomHandoffProblem(node: Pick<HandoffView, "threadId" | "botId" | "groupId"> & Partial<Pick<HandoffView, "kind">>, parent?: Pick<HandoffView, "threadId" | "botId" | "groupId"> | undefined): string | undefined;
  roomHandoffTarget(node: RoomAddress): RoomAddress;
  roomJobs: Pick<ReturnType<typeof createRoomJobs>, "useLanes" | "openLane" | "describeRoomJobs">;
  roomPostBudgets: Map<string, RoomPostBudget>;
  roomPostEligibility(bot: BotRecord, group: GroupRecord): { ok: true; } | { ok: false; status: number; error: string; };
  startOrQueueOpenedThread(botId: string, threadId: string, text: string, unattended: boolean, origin: { kind: "user"; request: string; } | { kind: "outside"; }): Promise<{ state: "running"; } | { state: "queued"; position: number; } | { state: "failed"; error: string; }>;
  store: Store;
  teamSetupRequests: TeamSetupRequestService;
  teammatePrompts: Pick<ReturnType<typeof createTeammatePrompts>, "actsForPerson">;
  threadLanguage(threadId: string): string | undefined;
  threadPersonKey(threadId: string): string | undefined;
  threadReadableFrom(): (other: string) => boolean;
  threadStarters: ThreadStarters;
  turnAttachmentKey(threadId: string, turnId?: string | undefined): string;
  turnAttachmentsByTurn: Map<string, ({ kind: "image"; path: string; mime: string; name?: string | undefined; fromTool?: true | undefined; source?: string | undefined; } | { kind: "file"; path: string; mime: string; name: string; source?: string | undefined; } | { kind: "audio"; path: string; mime: string; durationMs?: number | undefined; text?: string | undefined; })[]>;
  turnOrigin(capability: Pick<InternalCapability, "threadId" | "generation" | "externalRuntime" | "roomHandoffId">): { kind: "user"; request: string; } | { kind: "outside"; };
  updateChannel(groupId: string, value: unknown): GroupRecord;
  usageTrace: Pick<ReturnType<typeof createTraceRecorder>, "link">;
  validateModelProposal(selection: ModelSelection, current?: BotRecord | undefined): string | null;
}

export function createInternalCoordinationRoutes(deps: InternalCoordinationRouteDeps): InternalRouteHandler {
  const {
    EXTERNAL_RUNTIME_GENERATION, MAX_THREADS_OPENED_PER_TURN, MAX_WORKSPACE_BOTS, approvalBus, approvalModeForTurn, botNameClash,
    cfg, checkedModelSelection, connectorThread, coordinator, createChannel, defaultSelection, delegatedLevel, handoffOpener,
    internalCapabilityIsActive, isUnattended, lastHumanRoomMessageAt, liveTurnByThread, outsideLineage, parentThreadModel,
    peerReviewRequired, phoneSecretSubmissions, questionRouting, queuedStatus, refusedHandoffs, reportEscalation, retryThread,
    roomHandoffProblem, roomHandoffTarget, roomJobs, roomPostBudgets, roomPostEligibility, startOrQueueOpenedThread, store,
    teamSetupRequests, teammatePrompts, threadLanguage, threadPersonKey, threadReadableFrom, threadStarters, turnAttachmentKey,
    turnAttachmentsByTurn, turnOrigin, updateChannel, usageTrace, validateModelProposal,
  } = deps;
  return async ({ req, res, url, path, method, auth, json, readBody }, { internalCapability, internalSender, readInternalBody, requireActiveInternalCapability, delegatedThisTurn }) => {
    const EXTERNAL = internalCapability.generation === EXTERNAL_RUNTIME_GENERATION;
    const coordinateBots = async (call: CoordinateBotsCall): Promise<{ status: number; body: Record<string, unknown> }> => {
      const refuse = (status: number, error: string, more: Record<string, unknown> = {}) => ({ status, body: { error, ...more } });
      const source = store.groupByThread(internalCapability.threadId);
      if (source && (source.dm || !source.memberIds.includes(internalSender.id))) {
        return refuse(403, "Coordination needs a room you are a member of, or your own conversation.");
      }
      const address = { groupId: source?.id, threadId: internalCapability.threadId, botId: internalSender.id };
      const problem = roomHandoffProblem(address);
      if (problem) return refuse(403, problem);
      if (call.consult && call.reply === "none") return refuse(400, "consult asks a question whose answer comes back to you; leave reply out");
      const groupId = call.groupId ?? source?.id;
      const destination = groupId ? store.group(groupId) : undefined;
      if (groupId && !destination) return refuse(404, "No such room; use list_room_targets.");
      const botIds: string[] = [];
      for (const raw of call.botIds) {
        const resolved = resolveTeammate(store.bots, internalSender, raw);
        if ("error" in resolved) return refuse(403, resolved.error);
        botIds.push(resolved.id);
      }
      if (new Set(botIds).size !== botIds.length) return refuse(400, "bot_ids name the same teammate twice — send each teammate once");
      const addressedRoom = destination && { id: destination.id, name: destination.name, here: destination.id === source?.id };
      const roomThreadId = destination && (addressedRoom?.here ? address.threadId : destination.threadId);
      const targets = botIds.map(botId => roomHandoffTarget({ groupId: destination?.id, threadId: roomThreadId ?? store.bot(botId)?.threadId ?? "", botId }));
      const direct = targets.some(target => !target.groupId), fresh = direct && call.thread === "new";
      const folder = inMyFolderCwd(call.inMyFolder, direct, store.taskByThread(internalSender.id, address.threadId)?.cwd, DATA_DIR);
      if (fresh && !EXTERNAL && internalCapability.openedThreads >= MAX_THREADS_OPENED_PER_TURN) {
        return refuse(429, `You have already opened ${MAX_THREADS_OPENED_PER_TURN} threads this turn, which is the limit. Do not retry — finish your turn and tell the person which threads you still wanted to open, so they can open them or ask you again.`);
      }
      for (const target of targets) {
          // Echo only the id the caller sent, never a bot's name.
        const addressed = store.bot(target.botId);
        const eligibility =
          target.botId === internalSender.id ? "Choose a teammate, not yourself"
          : !addressed ? `No bot with id "${target.botId}" — call list_bots and copy the exact id from the result`
          : addressed.hidden ? `The bot with id "${target.botId}" is no longer available — call list_bots for the ones you can reach`
          : roomHandoffProblem(target, address);
        if (eligibility) return refuse(403, eligibility);
      }
      let approvalGranted = false;
      if (peerReviewRequired(internalSender, address.threadId)) {
        const verdicts = await Promise.all(targets.map(target =>
          requestPeerApproval(approvalBus, internalSender, store.bot(target.botId)!, call.message, call.consult ? "ask_bot" : "delegate_bot", address.threadId)));
        requireActiveInternalCapability();
        const blocked = verdicts.flatMap((verdict, index) => verdict === "allow" ? []
          : [{ botId: targets[index]!.botId, ...peerApprovalFailure(verdict) }]);
        if (blocked.length) return refuse(403,
          blocked.every(failure => failure.approvalOutcome === "deny")
            ? "Denied by user; no work sent."
            : `${blocked.map(failure => failure.error).join("; ")}; no work sent.`,
          { approvals: blocked });
        approvalGranted = true;
      }
      const requestBatchKey = destination ? randomUUID() : undefined, fanOut = targets.length > 1 ? randomUUID() : undefined;
      const generation = EXTERNAL ? randomUUID() : internalCapability.generation;
      if (EXTERNAL) {
        const opener = handoffOpener(internalCapability, address.threadId);
        const running = store.projectBotForTask(internalSender.id, address.threadId) ?? internalSender;
        coordinator.beginTurn({ id: generation, address, brief: call.message, level: approvalModeForTurn(running, true, address.threadId), ...(opener ? { opener } : {}) });
      }
      const mode: NonNullable<HandoffOptions["mode"]> = call.consult ? "consult" : call.reply === "none" ? "notify" : "work";
      const reply: NonNullable<HandoffOptions["reply"]> = call.reply === "none" ? "none" : EXTERNAL ? "poll" : "resume";
      const returns = reply === "none" ? "nothing comes back from it" : reply === "poll" ? "read its result with assignment_status" : "its result will resume you";
      const inRoom = targets.filter(target => target.groupId).length, lanes = inRoom > 0 && roomJobs.useLanes(destination!, roomThreadId!, inRoom, mode);
      const receipts: PeerDeliveryReceipt[] = [];
      const refused: string[] = [];
      const answeredForPerson = new Set<PeerDeliveryReceipt>();
      for (const target of targets) {
        let createdThread: string | undefined;
        const room = target.groupId ? destination : undefined;
        try {
          requireActiveInternalCapability();
          const recipient = store.bot(target.botId);
          if (!recipient) throw new Error("The recipient no longer exists");
          const opener = threadPersonKey(address.threadId);
          // A Chief answers, for the person, the question a teammate it manages waits on in a thread the Chief did not open.
          const forPerson = EXTERNAL || room || fresh || call.answers || mode !== "work" || call.thread === "standing" || !teammatePrompts.actsForPerson(internalSender, internalCapability.threadId) || !canManage(internalSender, recipient) || !threadReadableFrom()(call.thread) ? undefined : await questionRouting.answerForPerson({ sender: internalSender, senderThreadId: address.threadId, target: recipient, threadId: call.thread, message: call.message });
          if (forPerson) { if (forPerson.outcome === "failed") refused.push(forPerson.detail); else answeredForPerson.add(forPerson); receipts.push(forPerson); continue; }
          const continued = room || fresh ? undefined : workThreadFor(store, { botId: target.botId, botName: recipient.name, fromBotId: internalSender.id, fromThreadId: address.threadId, thread: call.thread, notice: mode === "notify",
            answering: coordinator.answersTo(internalCapability.roomHandoffId ?? generation), also: () => true });
          const relayed = EXTERNAL || (!call.answers && (room || fresh || mode === "consult")) ? undefined : await questionRouting.relay({ sender: internalSender, senderThreadId: address.threadId,
            senderNode: coordinator.node(internalCapability.roomHandoffId ?? generation), target: recipient, message: call.message, ...(call.answers ? { answers: call.answers } : {}), ...(continued ? { threadId: continued.threadId } : {}),
            ...(internalCapability.delegatedThisTurn ? { sentThisTurn: internalCapability.delegatedThisTurn } : {}) });
          if (relayed) { if (relayed.outcome === "failed") refused.push(relayed.detail); receipts.push(relayed); continue; }
          const lane = room && lanes ? roomJobs.openLane(room, target.threadId, target.botId, internalSender, call.message) : undefined;
          const via = lane ? "lane" : room ? "room" : "direct";
          if (lane?.created) createdThread = lane.threadId;
          if (lane) delegatedLevel.apply(internalSender, internalCapability.threadId, internalCapability.roomHandoffId ?? generation, recipient, lane.threadId);
          if (!room) {
            const opened = { botId: internalSender.id, name: internalSender.name, threadId: address.threadId, at: Date.now() };
            const task = continued ?? (fresh
              ? store.createTask(target.botId, call.title ?? (call.message.replace(/\s+/g, " ").trim().slice(0, 60) || `From ${internalSender.name}`), false, call.projectId, opened, undefined, undefined, folder.cwd)
              : store.createTask(target.botId, `@${internalSender.name} · work`, false, undefined, { ...opened, kind: "work" }, undefined, undefined, folder.cwd));
            if (!task) throw new Error("The recipient no longer exists");
            target.threadId = task.threadId;
            if (!continued) createdThread = task.threadId;
            delegatedLevel.apply(internalSender, internalCapability.threadId, internalCapability.roomHandoffId ?? generation, recipient, target.threadId);
          }
          const routed = lane ? { botId: target.botId, threadId: lane.threadId } : target;
          outsideLineage.carry(address.threadId, routed.threadId);
          const { node, duplicate } = coordinator.enqueue(address, generation, internalCapability.roomHandoffId, routed, call.message, {
            mode, reply, thread: lane || fresh ? "new" : "standing", approvalGranted, rework: call.rework, ...(lane ? {} : { requestBatchKey }), ...(fanOut ? { fanOut } : {}),
            ...(call.doneWhen ? { doneWhen: call.doneWhen } : {}),
          });
          usageTrace.link(node.id, node.parentId, { threadId: internalCapability.threadId, turnId: liveTurnByThread.get(internalCapability.threadId) ?? "" });
          if (duplicate && createdThread) store.deleteTask(target.botId, createdThread);
          else if (createdThread) {
            threadStarters.set(createdThread, opener);
            if (fresh && !EXTERNAL) internalCapability.openedThreads += 1;
          }
          createdThread = undefined;
          const title = via === "room" ? undefined : store.taskByThread(node.botId, node.threadId)?.title;
          const finished: Partial<Record<HandoffView["status"], string>> = {
            completed: "it already finished and its result stands; send it with rework=true to run it again",
            failed: "it failed; send it with rework=true to retry", cancelled: "it was cancelled; send it with rework=true to retry",
          };
          const notSent = duplicate && finished[node.status] ? `not sent again: ${finished[node.status]}` : undefined;
          if (notSent) refused.push(notSent);
          receipts.push(peerDeliveryReceipt({
            botId: node.botId,
            botName: recipient.name,
            outcome: notSent ? "failed" : !duplicate || node.status === "queued" ? "queued" : "injected",
            detail: notSent ?? (duplicate
              ? `already sent: it is ${node.status === "queued" ? "queued" : "under way"} and ${returns}`
              : lane
                ? `runs in its own thread "${lane.title}", in parallel with the other room jobs; its result posts in this room and ${returns}`
                : title
                  ? `${outsideRoomNote(addressedRoom, via)}sent to "${title}"; it runs after anything still running there`
                  : "handed to the coordinator; the teammate's turn has not started yet"),
            requestId: node.id,
            ...(via === "room" ? {} : { threadId: node.threadId }),
          }));
          if (!duplicate) {
            if (!EXTERNAL) delegatedThisTurn(node.id);
            store.appendMessage(address.threadId, sentRow({ sender: internalSender, recipient, threadId: node.threadId, room: addressedRoom, via, language: threadLanguage(address.threadId),
              reason: call.reason, doneWhen: call.doneWhen ? redactSecretsInText(call.doneWhen) : undefined, title: store.taskByThread(recipient.id, node.threadId)?.title }));
          }
        } catch (error) {
          if (createdThread) store.deleteTask(target.botId, createdThread);
          const said = error instanceof Error ? error.message : String(error);
          refused.push(said);
            // A bot hidden since the call was admitted is not the sender's to see: keep the id, no current name.
          const current = store.bot(target.botId);
          receipts.push(peerDeliveryReceipt({ botId: target.botId, ...(current && !current.hidden ? { botName: current.name } : {}), outcome: "failed", detail: said }));
        }
      }
      const sent = refused.length < receipts.length;
      const answeredOnly = answeredForPerson.size > 0 && receipts.every((receipt) => receipt.outcome === "failed" || answeredForPerson.has(receipt));
      const lead = destination && sent ? roomJobs.describeRoomJobs(destination, roomThreadId!, receipts,
        { senderId: internalSender.id, returns, lanes, awaited: reply !== "none" }) : "";
      if (EXTERNAL) coordinator.endTurn(generation, { ok: sent, text: sent ? "" : refused.join("; ") });
      const message = reply === "none"
        ? "Sent one way. Nothing comes back and nothing resumes you; continue your turn."
        : answeredOnly
          ? "Answered for the person. Nothing from this call comes back or resumes you; continue your turn and tell the person what you answered."
        : reply === "poll"
          ? "Handed to the coordinator. Read each result with assignment_status (id: a receipt's requestId, or rootId for the whole call), long-polling with wait_ms."
          : "End your turn after sending all work. These actual teammates will reply and resume you automatically. Do not poll or wait.";
      return { status: sent ? 200 : 409, body: { receipts, ...(sent ? { message: lead ? `${lead} ${message}` : message } : { error: refused.join("; ") }),
        ...(EXTERNAL && sent ? { rootId: generation } : {}) } };
    };
    if (method === "GET" && path === "/api/internal/assignment-status") {
      const id = url.searchParams.get("id")?.trim() ?? "";
      const fromThreadId = internalCapability.threadId;
      if (!connectorThread(internalSender.id, fromThreadId)) return json(res, 403, { error: "source conversation does not belong to sender" });
      type Row = NonNullable<ReturnType<Coordinator["status"]>>["assignment"];
      const queuedWaiting = (id: string) => { const node = coordinator.node(id); return node?.status === "queued" ? { waiting: queuedStatus(node) } : {}; };
      const shape = (a: Row) => ({
        id: a.id, botId: a.assignee.botId, botName: store.bot(a.assignee.botId)?.name ?? a.assignee.botId, status: a.status,
        ...(a.outcome !== undefined ? { outcome: a.outcome } : {}), ...(a.outcomeDetail !== undefined ? { outcomeDetail: a.outcomeDetail } : {}),
        result: a.result, ...(a.question !== undefined ? { question: a.question } : {}), mode: a.mode, reply: a.reply, ...queuedWaiting(a.id),
        createdAt: a.createdAt, ...(a.startedAt !== undefined ? { startedAt: a.startedAt } : {}), ...(a.finishedAt !== undefined ? { finishedAt: a.finishedAt } : {}),
      });
        // Only this conversation's own tree; a row of another conversation is refused.
      const owned = (a: Row) => coordinator.node(a.rootId)?.threadId === fromThreadId;
      const reachable = (a: Row) => { const target = store.bot(a.assignee.botId); return !target || target.id === internalSender.id || canReach(internalSender, target); };
      if (!id) {
        const outstanding = coordinator.outstandingFor(fromThreadId).flatMap(n => { const row = coordinator.status(n.id)?.assignment; return row && reachable(row) ? [shape(row)] : []; });
        return json(res, 200, { outstanding });
      }
      if (internalCapability.delegatedThisTurn?.has(id)) {
        return json(res, 409, { error: `Assignment ${id} was handed out during this turn. Finish your response now so the teammate can work; its result returns to this conversation and resumes you. Do not check or wait for it until a later turn.` });
      }
      const waitMs = Math.min(Math.max(Number(url.searchParams.get("wait_ms")) || 0, 0), 240_000);
      const deadline = Date.now() + waitMs;
      const settled = new Set(["completed", "failed", "cancelled"]);
      for (;;) {
        requireActiveInternalCapability();
        const status = coordinator.status(id);
        if (!status) return json(res, 404, { error: "unknown assignment id" });
        if (!owned(status.assignment)) return json(res, 403, { error: "that assignment belongs to a different conversation" });
        if (!reachable(status.assignment)) return json(res, 403, { error: "Result withheld: team access changed while the teammate was working" });
        if (settled.has(status.assignment.status) || Date.now() >= deadline) {
          if (EXTERNAL && !status.assignment.parentId) {
            const lanes = new Map<string, { botId?: string; threadId?: string; runId?: string }>();
            for (const item of status.inbox) {
              if (item.deliveredAt !== undefined) continue;
              lanes.set(`${item.ownerBotId}\u0000${item.ownerThreadId}\u0000${item.ownerRunId}`, {
                ...(item.ownerBotId !== undefined ? { botId: item.ownerBotId } : {}),
                ...(item.ownerThreadId !== undefined ? { threadId: item.ownerThreadId } : {}),
                ...(item.ownerRunId !== undefined ? { runId: item.ownerRunId } : {}),
              });
            }
            for (const lane of lanes.values()) coordinator.poll(lane);
          }
          const current = coordinator.status(id) ?? status;
          return json(res, 200, { assignment: shape(current.assignment), children: current.children.map(shape), inbox: current.inbox });
        }
        await new Promise((wake) => setTimeout(wake, 500));
      }
    }
    if (method === "POST" && path === "/api/internal/coordinate-bots") {
      const parsed = z.object({
        groupId: z.string().min(1).max(128).optional(),
        botIds: z.array(z.string().min(1).max(128)).min(1).max(4).refine(ids => new Set(ids).size === ids.length),
        message: z.string().trim().min(1).max(4000),
        reason: z.string().trim().max(200).optional(),
        rework: z.boolean().default(false),
        thread: z.string().trim().min(1).max(128).default("standing"), title: z.string().trim().max(80).refine(fitsOnOneLine).optional(),
        reply: z.enum(["resume", "none"]).default("resume"),
        consult: z.boolean().default(false),
        inMyFolder: z.boolean().optional(),
        done_when: z.string().trim().max(1000).optional(), answers: z.string().trim().min(1).max(128).optional(),
      }).safeParse(await readInternalBody());
      if (!parsed.success) return json(res, 400, { error: coordinateTooLong(parsed.error.issues) ?? "Provide 1-4 distinct botIds and a message of 1-4000 characters; thread is standing, new or the id of a thread you opened on that teammate, title one line of at most 80 characters, reply is resume or none, consult is a boolean, done_when at most 1000 characters." });
      const { groupId, botIds, message, reason, rework, thread, title, reply, consult, inMyFolder, done_when: doneWhen, answers } = parsed.data;
      const result = await coordinateBots({ groupId, botIds, message, reason: reason || undefined, rework, thread, title: title || undefined, reply, consult, inMyFolder, doneWhen: doneWhen || undefined, ...(answers ? { answers } : {}) }); refusedHandoffs.settled(internalCapability.threadId, internalSender, botIds, result.status);
      return json(res, result.status, result.body);
    }
    if (method === "GET" && path === "/api/internal/room-targets") {
      const source = store.groupByThread(internalCapability.threadId);
      if (source && (source.dm || !source.memberIds.includes(internalSender.id))) {
        return json(res, 403, { error: "Coordination needs a room you are a member of, or your own conversation." });
      }
      const address = { groupId: source?.id, threadId: internalCapability.threadId, botId: internalSender.id };
      const problem = roomHandoffProblem(address);
      if (problem) return json(res, 403, { error: problem });
      const rooms = store.groups.filter(g => !g.dm).map(g => ({
        id: g.id, name: g.name, workingFolder: g.cwd || null,
        members: g.memberIds.map(id => store.bot(id)).filter(b => b && b.id !== internalSender.id &&
          !roomHandoffProblem({ groupId: g.id, threadId: g.id === source?.id ? address.threadId : g.threadId, botId: b.id }, address))
          .map(b => ({ id: b!.id, name: b!.name, title: b!.title, busy: b!.busy })),
      })).filter(g => g.members.length);
      return json(res, 200, { currentRoom: source ? { id: source.id, name: source.name, workingFolder: source.cwd || null } : null,
        bots: reachablePeers(store.bots, internalSender).map(bot => ({ id: bot.id, name: bot.name, title: bot.title, busy: bot.busy })),
        rooms, note: "Each bot uses its own environment and permissions. Files are not transferred: pass absolute paths only when accessible to the recipient, otherwise pass the content." });
    }
    if (method === "POST" && path === "/api/internal/retry-thread") {
      const body = await readInternalBody();
      const from = internalSender;
      const fromThreadId = internalCapability.threadId;
      if (!chiefLevel(from) || from.hidden) return json(res, 403, { error: "only a Chief of Staff can retry a teammate's thread" });
      // `toBotId`/`toThreadId`: the guard above reads bare botId/threadId as the caller's own identity.
      const botId = typeof body.toBotId === "string" ? body.toBotId : "";
      const threadId = typeof body.toThreadId === "string" ? body.toThreadId : "";
      const note = typeof body.note === "string" ? body.note.trim() : "";
      const target = store.bot(botId);
      if (!target || target.id === from.id) return json(res, 404, { error: "no such teammate" });
      if (!canManage(from, target)) {
        return json(res, 403, { error: "that bot is not on this Chief's team — call list_bots for the ones you can reach" });
      }
      if (store.groupByThread(threadId)) return json(res, 400, { error: "that is a room thread — use coordinate_bots in the room instead" });
      const task = store.taskByThread(target.id, threadId);
      if (!task) return json(res, 404, { error: "no such thread on that bot" });
      requireActiveInternalCapability();
      try {
        await retryThread({ chief: from, bot: target, threadId, note, unattended: isUnattended(from.id, fromThreadId) });
      } catch (error) {
        return json(res, 409, { error: error instanceof Error ? error.message : String(error) });
      }
      store.appendMessage(fromThreadId, {
        role: "bot",
        kind: "activity",
        tool: { name: `Retried ${target.name}'s thread #${task.title}`, ok: true },
        threadRef: { botId: target.id, threadId, title: task.title },
      });
      return json(res, 200, { started: true, message: `${target.name}'s thread #${task.title} is running again. Its result stays in that thread; you are not woken for it — check later with list_threads or session_search if you need to.` });
    }
    if (await dispatchRoutes([createInternalEscalateRoutes({
      readBody: readInternalBody, requireActive: requireActiveInternalCapability,
      report: (reason) => reportEscalation({ kind: "raised", bot: internalSender, threadId: internalCapability.threadId, gate: RAISED_GATE, reason, alreadyNotified: false }),
    })], { req, res, url, path, method, auth, json, readBody })) return;
    // post_to_room appends role "bot", never "user" (which would start a round of real turns), starts no turn, and takes membership from the record.
    if (method === "POST" && path === "/api/internal/post-to-room") {
      const body = await readInternalBody();
      const from = internalSender;
      const fromThreadId = internalCapability.threadId;
      const owner = connectorThread(from.id, fromThreadId);
      if (!owner) return json(res, 403, { error: "source conversation does not belong to sender" });
      const groupId = String(body.groupId ?? "").trim();
      const message = String(body.message ?? "").trim();
      const attachVoiceNote = body.attachVoiceNote === true;
      if (body.attachVoiceNote !== undefined && typeof body.attachVoiceNote !== "boolean") {
        return json(res, 400, { error: "attachVoiceNote must be true or false" });
      }
      if (!groupId || !message) {
        return json(res, 400, { error: "post_to_room needs group_id (from list_rooms) and message" });
      }
      if ((internalCapability.roomPosts ?? 0) >= MAX_ROOM_POSTS_PER_TURN) {
        return json(res, 429, { error: `You have already posted ${MAX_ROOM_POSTS_PER_TURN} times this turn, which is the limit. Do not retry — finish your turn and say anything further to the user directly.` });
      }
      if (message.length > ROOM_POST_MAX_CHARS) {
        return json(res, 400, {
          error: `a room post is at most ${ROOM_POST_MAX_CHARS} characters — post the short version and keep the detail in your own reply`,
        });
      }
      let room = store.group(groupId);
      if (!room) return json(res, 404, { error: "no such room — call list_rooms and copy the exact id from the result" });
      if (room.id === owner.group?.id) {
        return json(res, 409, { error: "you are already speaking in that room — say it in your reply instead" });
      }
      const eligibility = roomPostEligibility(from, room);
      if (!eligibility.ok) return json(res, eligibility.status, { error: eligibility.error });
      const sameName = roomPostRefusal(body.mentionIds, message, room, (id) => store.bot(id)); if (sameName) return json(res, sameName.status, { error: sameName.error });
      // The budget is read BEFORE any approval card and CHARGED only on the path that actually appends.
      const askBudget = (bot: BotRecord, group: GroupRecord) => {
        const attempt: RoomPostAttempt = {
          botId: bot.id,
          botName: bot.name,
          text: message,
          now: Date.now(),
        };
        const askedAt = owner.group ? undefined : personAskAt.get(fromThreadId);
        const spokeAt = Math.max(lastHumanRoomMessageAt(group) ?? -Infinity, askedAt ?? -Infinity);
        if (Number.isFinite(spokeAt)) attempt.lastHumanAt = spokeAt;
        return decideRoomPost(roomPostBudgets.get(group.id) ?? emptyRoomPostBudget(), attempt);
      };
      // A refusal is stored, an allowance is not: losing a refusal would let a ring re-form one call later.
      const preflight = askBudget(from, room);
      if (!preflight.allowed) {
        roomPostBudgets.set(room.id, preflight.budget);
        return json(res, 429, { error: preflight.message });
      }
      let poster = from;
      if (peerReviewRequired(from, fromThreadId)) {
        // A bot the user asked to be consulted about is consulted here too, or this would be the one way round it.
        const verdict = await requestPeerApproval(
          approvalBus,
          from,
          { id: room.id, name: room.name },
          message,
          "post_to_room",
          fromThreadId,
        );
        requireActiveInternalCapability();
        if (verdict !== "allow") return json(res, 200, peerApprovalFailure(verdict));
        // Re-read both records, so nothing is posted through on a stale decision.
        const freshFrom = store.bot(internalSender.id);
        const freshRoom = store.group(groupId);
        if (!freshFrom || !freshRoom) return json(res, 404, { error: "that bot or room no longer exists" });
        const stillEligible = roomPostEligibility(freshFrom, freshRoom);
        if (!stillEligible.ok) return json(res, stillEligible.status, { error: stillEligible.error });
        poster = freshFrom;
        room = freshRoom;
      }
      const decision = askBudget(poster, room);
      roomPostBudgets.set(room.id, decision.budget);
      if (!decision.allowed) return json(res, 429, { error: decision.message });
      // Reading the mark keeps its window alive through a turn that only posts; an aged-out mark would hand the next hop to auto-approve.
      const unattended = isUnattended(poster.id, internalCapability.threadId);
      let attachedVoiceNote = false;
      let stagedAttachments: NonNullable<Message["attachments"]> = [];
      let detachParkedAudio: (() => void) | undefined;
      if (attachVoiceNote) {
        const parkedKey = turnAttachmentKey(fromThreadId, liveTurnByThread.get(fromThreadId));
        const parked = turnAttachmentsByTurn.get(parkedKey) ?? [];
        const audio = parked.filter((attachment) => attachment.kind === "audio");
        if (!audio.length) {
          return json(res, 400, { error: "no voice note to attach — call send_voice_note in this turn first" });
        }
        stagedAttachments = audio.map((attachment) => ({
          kind: "audio" as const,
          path: attachment.path,
          mime: attachment.mime,
          ...(attachment.text?.trim() ? { text: redactSecretsInText(attachment.text.trim()) } : {}),
        }));
        attachedVoiceNote = true;
        // Unpark only after the append lands: a persistence failure must leave the clip parked.
        detachParkedAudio = () =>
          turnAttachmentsByTurn.set(
            parkedKey,
            parked.filter((attachment) => attachment.kind !== "audio"),
          );
      }
      const posted = store.appendMessage(room.threadId, {
        role: "bot",
        kind: "text",
        text: message,
        from: { botId: poster.id, name: poster.name, color: poster.color },
        peerPost: unattended ? { unattended: true } : {},
        ...(attachedVoiceNote ? { attachments: stagedAttachments } : {}),
      });
      internalCapability.roomPosts = (internalCapability.roomPosts ?? 0) + 1;
      detachParkedAudio?.();
      store.patchGroup(room.id, { unread: true });
      const chip: Omit<Message, "id" | "at"> = {
        role: "bot",
        kind: "activity",
        tool: { name: serverLine(threadLanguage(fromThreadId), "server.rooms.postedIn", { room: room.name }), ok: true },
        comm: { groupId: room.id, withBotId: poster.id, withName: room.name, withColor: poster.color },
      };
      if (owner.group) chip.from = { botId: poster.id, name: poster.name, color: poster.color };
      store.appendMessage(fromThreadId, chip);
      return json(res, 201, { ok: true, messageId: posted.id, roomName: room.name, attachedVoiceNote });
    }
    // start_thread never activates: a bot must not move what the person is looking at.
    if (method === "POST" && path === "/api/internal/threads") {
      const body = await readInternalBody();
      const from = internalSender;
      const fromThreadId = internalCapability.threadId;
      const owner = connectorThread(from.id, fromThreadId);
      if (!owner) return json(res, 403, { error: "source conversation does not belong to sender" });
      if (
        body.depth !== undefined &&
        (!Number.isInteger(body.depth) || body.depth < 0 || body.depth !== internalCapability.depth)
      ) {
        return json(res, 403, { error: "the recursion depth does not match this turn" });
      }
      const title = String(body.title ?? "").trim();
      const message = String(body.message ?? "").trim();
      if (!title || !message) return json(res, 400, { error: "title and message are required" });
      if (title.length > 80) return json(res, 400, { error: "title must be at most 80 characters" });
      if (!fitsOnOneLine(title)) return json(res, 400, { error: "title must fit on one line" });
      if (internalCapability.openedThreads >= MAX_THREADS_OPENED_PER_TURN) {
        return json(res, 429, { error: `You have already opened ${MAX_THREADS_OPENED_PER_TURN} threads this turn, which is the limit. Do not retry — finish your turn and tell the person which threads you still wanted to open, so they can open them or ask you again.` });
      }
      const toBotId = typeof body.toBotId === "string" && body.toBotId.trim() ? body.toBotId.trim() : from.id;
      const target = store.bot(toBotId);
      if (!target) return json(res, 404, { error: "no such bot" });
      const folder = typeof body.folder === "string" ? body.folder.trim() : "";
      let projectId: string | undefined;
      if (folder) {
        const project = (target.projects ?? []).find(
          (candidate) => candidate.id === folder || candidate.name.trim().toLowerCase() === folder.toLowerCase(),
        );
        if (!project) {
          const names = (target.projects ?? []).map((candidate) => candidate.name).join(", ");
          return json(res, 400, { error: `@${target.name} has no folder named "${folder}"${names ? ` — the folders are: ${names}` : " — it has no folders; leave folder out"}` });
        }
        projectId = project.id;
      }
      const sourceTitle = owner.group ? owner.group.name : (store.taskByThread(from.id, fromThreadId)?.title ?? "");
      const picked = body.modelSelection === undefined ? null : checkedModelSelection(body.modelSelection, undefined, true); const refused = !picked ? null : target.id !== from.id ? "model_selection is only for threads on yourself" : !picked.ok ? picked.error : validateModelProposal(picked.selection, from); if (refused) return json(res, 400, { error: refused });
      if (target.id === from.id) { const selfRefused = selfThreadRefusal({ handoff: Boolean(internalCapability.roomHandoffId), requestLine: store.activePath(fromThreadId).findLast((line) => line.role === "user" && line.kind === "text") }); if (selfRefused) return json(res, 409, { error: selfRefused });
        const inherited = picked?.ok ? { modelSelection: picked.selection, approvalMode: undefined } : parentThreadModel(from.id, fromThreadId);
        const task = store.createTask(from.id, title, false, projectId, { botId: from.id, name: from.name, at: Date.now() }, inherited.approvalMode, inherited.modelSelection);
        if (!task) return json(res, 500, { error: "couldn't create that thread" });
        threadStarters.set(task.threadId, threadPersonKey(fromThreadId));
        internalCapability.openedThreads += 1;
        const chip: Omit<Message, "id" | "at"> = {
          role: "bot",
          kind: "activity",
          tool: { name: serverLine(threadLanguage(fromThreadId), "server.rooms.openedThread", { title: task.title }), ok: true },
          threadRef: { botId: from.id, threadId: task.threadId, title: task.title },
        };
        if (owner.group) chip.from = { botId: from.id, name: from.name, color: from.color };
        store.appendMessage(fromThreadId, chip);
        // Mark the bot's own words, so a later turn never mistakes the request for the person's; a person's own request
        // travels with it, so the person's words decide the scope.
        const origin = turnOrigin(internalCapability);
        const opening = selfThreadOpening({ sourceTitle, origin, message });
        const outcome = await startOrQueueOpenedThread(from.id, task.threadId, opening, isUnattended(from.id, fromThreadId), origin);
        return json(res, 201, {
          threadId: task.threadId,
          title: task.title,
          botId: from.id,
          botName: from.name,
          self: true,
          limit: maxConcurrentBotThreads(cfg),
          ...outcome,
        });
      }
      const result = await coordinateBots({ botIds: [target.id], message, rework: false, thread: "new", reply: "resume", consult: false, title, projectId });
      return json(res, result.status, result.body);
    }
    if (method === "POST" && path === "/api/internal/create-bot") {
      const body = await readInternalBody();
      const chief = internalSender;
      const fromThreadId = internalCapability.threadId;
      const owner = connectorThread(chief.id, fromThreadId);
      if (!owner) {
        return json(res, 403, { error: "source conversation does not belong to sender" });
      }
      if (!chiefLevel(chief)) {
        return json(res, 403, { error: "only the Chief of Staff can create operator bots" });
      }
      if (internalCapability.createdBots >= MAX_CREATED_BOTS_PER_TURN) {
        return json(res, 429, { error: `You can create at most ${MAX_CREATED_BOTS_PER_TURN} bots in one turn. Use the team you have before adding more.` });
      }
      if (store.bots.length >= MAX_WORKSPACE_BOTS) {
        return json(res, 409, { error: `this workspace is limited to ${MAX_WORKSPACE_BOTS} bots` });
      }
      const name = String(body.name ?? "").trim();
      const role = String(body.role ?? "").trim();
      const instructions = String(body.instructions ?? "").trim();
      if (!name || !role || !instructions) {
        return json(res, 400, { error: "name, role, and instructions are required" });
      }
      if (name.length > 80) return json(res, 400, { error: "name must be at most 80 characters" });
      if (role.length > 120) return json(res, 400, { error: "role must be at most 120 characters" });
      // Both fields are quoted into every other room member's system prompt, one line each.
      if (!fitsOnOneLine(name)) return json(res, 400, { error: "name must fit on one line" });
      if (!fitsOnOneLine(role)) return json(res, 400, { error: "role must fit on one line" });
      if (instructions.length > MAX_CREATED_BOT_INSTRUCTIONS) {
        return json(res, 400, { error: `instructions must be at most ${MAX_CREATED_BOT_INSTRUCTIONS} characters; these are ${instructions.length}. Shorten them to what this bot does and how it works, or create it with propose_team_setup, where soul takes up to ${BOT_PROFILE_LIMITS.soul} bytes.` });
      }
      let selection: ModelSelection;
      if (body.modelSelection === undefined) {
        selection = await defaultSelection();
      } else {
        const checked = checkedModelSelection(body.modelSelection, undefined, true);
        if (!checked.ok) return json(res, checked.status, { error: checked.error });
        selection = checked.selection;
      }
      let cwd: string | undefined;
      if (body.cwd !== undefined) {
        const checkedCwd = validateBotCwd(body.cwd);
        if (!checkedCwd.ok) return json(res, 400, { error: checkedCwd.error });
        cwd = checkedCwd.cwd ?? undefined;
      }
      // Discovery can yield; check current authority and capacity again before writing.
      if (store.bot(chief.id) !== chief || chief.hidden || !chiefLevel(chief) || !connectorThread(chief.id, fromThreadId)) {
        return json(res, 403, { error: "only an active Chief of Staff can create operator bots" });
      }
      if (internalCapability.createdBots >= MAX_CREATED_BOTS_PER_TURN) {
        return json(res, 429, { error: `You can create at most ${MAX_CREATED_BOTS_PER_TURN} bots in one turn. Use the team you have before adding more.` });
      }
      if (store.bots.length >= MAX_WORKSPACE_BOTS) return json(res, 409, { error: `this workspace is limited to ${MAX_WORKSPACE_BOTS} bots` });
      const duplicate = store.bots.find(
        (candidate) =>
          !candidate.hidden &&
          candidate.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (duplicate) {
        return json(res, 409, { error: `@${duplicate.name} already exists; use list_bots` });
      }
      const summary = instructions.split("\n").find((line) => line.trim())?.trim() ?? "";
      const setup = {
        botId: chief.id,
        threadId: fromThreadId,
        canCommit: () => internalCapabilityIsActive(internalCapability),
        ...(owner.group ? { from: { botId: chief.id, name: chief.name, color: chief.color } } : {}),
        plan: {
          reason: `Add @${name} (${role}) to the team.`,
          operations: [{
            action: "create",
            key: "create_bot",
            fields: {
              name,
              title: role,
              description: summary.length > 200 ? `${summary.slice(0, 199).trimEnd()}…` : summary,
              soul: instructions,
              modelSelection: selection,
              ...(cwd !== undefined ? { cwd } : {}),
            },
          }],
        },
      };
      const proposed = await teamSetupRequests.submit(setup);
      if (proposed.state === "applied" || proposed.state === "pending") {
        internalCapability.createdBots += 1;
        appendDecision(DATA_DIR, { threadId: fromThreadId, requestId: proposed.requestId, botId: chief.id,
          tool: "create_bot", summary: proposed.detail, decision: proposed.state === "applied" ? "auto-approved" : "card-shown",
          source: "appliedBy" in proposed ? proposed.appliedBy : "profile" });
      }
      if (proposed.state === "pending") return json(res, 201, proposed);
      const createdId = "result" in proposed ? proposed.result.bots.find((bot) => bot.action === "created")?.id : undefined;
      const created = createdId ? store.bot(createdId) : undefined;
      if (!created) return json(res, 201, proposed);
      return json(res, 201, {
        ...proposed,
        id: created.id,
        name: created.name,
        title: created.title,
        model: created.modelSelection.model,
        modelSelection: created.modelSelection, ...(botNameClash.warning(created.name) ? { warning: botNameClash.warning(created.name) } : {}),
      });
    }
    if (method === "POST" && (path === "/api/internal/create-room" || path === "/api/internal/manage-room")) {
      const body = await readInternalBody();
      const chief = store.bot(internalCapability.botId)!;
      if (chief.hidden || !chiefLevel(chief) || !connectorThread(chief.id, internalCapability.threadId)) {
        return json(res, 403, { error: "only an active Chief of Staff can manage rooms" });
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json(res, 400, { error: "room request must be a JSON object" });
      }
      if (peerReviewRequired(chief, internalCapability.threadId)) {
        return json(res, 403, { error: "peer approval is required; ask the user to make this room change" });
      }
      const allowedIds = new Set([chief.id, ...reachablePeers(store.bots, chief).map((bot) => bot.id)]);
      const allowedRoster = (ids: string[]) => ids.includes(chief.id) && ids.every((id) => allowedIds.has(id));
      if (path === "/api/internal/create-room") {
        if ((internalCapability.createdRooms ?? 0) >= 4) {
          return json(res, 429, { error: "you can create at most 4 rooms in one turn" });
        }
        const parsed = z.object({
          fromBotId: z.string().optional(), fromThreadId: z.string().optional(),
          name: z.string().trim().min(1).max(100), memberIds: z.array(z.string()).min(1).max(100),
          bulletin: z.string().max(12_000).optional(),
        }).strict().safeParse(body);
        if (!parsed.success) return json(res, 400, { error: "provide a room name, memberIds, and optional bulletin (at most 12000 characters)" });
        const memberIds = [...new Set([chief.id, ...parsed.data.memberIds])];
        if (!allowedRoster(memberIds)) {
          return json(res, 403, { error: "include yourself and only active bots you can reach (list_bots)" });
        }
        const group = createChannel({
          name: redactSecretsInText(parsed.data.name), memberIds,
          setup: {
            bulletin: redactSecretsInText(parsed.data.bulletin ?? ""),
            defaultResponder: deciderReady(cfg, "roomRouting") ? { kind: "auto", fallbackBotId: chief.id } : { kind: "member", botId: chief.id },
          },
        });
        internalCapability.createdRooms = (internalCapability.createdRooms ?? 0) + 1;
        return json(res, 201, { id: group.id, name: group.name, memberIds: group.memberIds, memberCount: group.memberIds.length });
      }
      const parsed = z.object({
        fromBotId: z.string().optional(), fromThreadId: z.string().optional(),
        roomId: z.string(), action: z.enum(["add_members", "remove_members", "set_members", "rename", "set_bulletin", "new_thread"]),
        memberIds: z.array(z.string()).min(1).max(100).optional(),
        name: z.string().trim().min(1).max(100).optional(), bulletin: z.string().max(12_000).optional(),
      }).strict().safeParse(body);
      if (!parsed.success) return json(res, 400, { error: "provide roomId and a supported room action" });
      const room = store.group(parsed.data.roomId);
      if (!room || room.dm || !allowedRoster(room.memberIds)) {
        return json(res, 403, { error: "you can only manage rooms you belong to whose members you can all reach; no bot needs adding to get work, since coordinate_bots reaches bots outside the room directly" });
      }
      const { action, memberIds, name, bulletin } = parsed.data;
      if (action === "new_thread") {
        const opened = openRoomThread({ store, turn: internalCapability, room, name, savingCredential: phoneSecretSubmissions.hasGroup(room.id) });
        return json(res, opened.status, opened.body);
      }
      const patch: Record<string, unknown> = {};
      if (action === "rename") {
        if (name === undefined) return json(res, 400, { error: "rename requires a name" });
        patch.name = redactSecretsInText(name);
      } else if (action === "set_bulletin") {
        if (bulletin === undefined) return json(res, 400, { error: "set_bulletin requires bulletin text; use an empty string to clear it" });
        patch.bulletin = redactSecretsInText(bulletin);
      } else {
        if (!memberIds || memberIds.some((id) => !allowedIds.has(id))) {
          return json(res, 403, { error: "memberIds must name only yourself or active bots you can reach (list_bots)" });
        }
        const next = action === "add_members" ? [...new Set([...room.memberIds, ...memberIds])]
          : action === "remove_members" ? room.memberIds.filter((id) => !memberIds.includes(id)) : memberIds;
        if (!allowedRoster(next)) return json(res, 403, { error: "keep yourself in the room; only the user can remove its managing Chief" });
        patch.memberIds = next;
      }
      const updated = updateChannel(room.id, patch);
      return json(res, 200, { ok: true, memberIds: updated.memberIds, memberCount: updated.memberIds.length, message: `Updated room “${updated.name}”.` });
    }
    return PASS;
  };
}
