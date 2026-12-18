import type { DirectApply } from "../direct-apply.ts";
import type { GroupRecord, Store } from "../store.ts";
import type { InternalCapability } from "../internal-capability.ts";
import type { ModelRequestService } from "../model-requests.ts";
import type { ProfileRequestService } from "../profile-requests.ts";
import type { ProviderRegistry } from "../harness/registry.ts";
import type { RoutineManager } from "../routines.ts";
import type { RoutineRequestService } from "../routine-requests.ts";
import type { TeamSetupRequestService } from "../team-setup-requests.ts";
import type { WebhookManager } from "../webhooks.ts";
import type { createTeamMemoryRequests } from "../team-memory-requests.ts";
import { ATTACHMENTS_DIR, deleteAttachment } from "../attachments.ts";
import type { BotRecord } from "../store.ts";
import { DATA_DIR } from "../config.ts";
import { TEAM_MEMORY_KINDS, type TeamMemoryKind } from "../team-memory.ts";
import { WebhookRequestError, type WebhookRequestService } from "../webhook-requests.ts";
import { addressFor } from "../webhook-address.ts";
import { appendDecision } from "../decision-log.ts";
import { attachForTurn, attachedFileLine, saveBotAttachment } from "../bot-attachment.ts";
import { createInternalTeamRoutes } from "./internal-team.ts";
import { listTriggers, parseTriggerRequest, triggerTarget } from "../trigger-tools.ts";
import { sameAudience } from "../bot-visibility.ts";
import { z } from "zod";
import { PASS, dispatchRoutes } from "./table.ts";
import type { InternalRouteHandler } from "./internal.ts";

const MAX_ATTACHED_FILES_PER_TURN = 10;

export interface InternalRequestRouteDeps {
  appliesDirectly(botId: string, threadId: string): DirectApply | null;
  connectorThread(botId: string, threadId: string): { bot: BotRecord; group: undefined; } | { bot: BotRecord; group: GroupRecord; } | null;
  internalCapabilityIsActive(capability: InternalCapability): boolean;
  liveTurnByThread: Map<string, string>;
  messageFileRootsForThread(senderId: string, threadId: string): string[];
  modelRequests: ModelRequestService;
  outsideDrivenThread(threadId: string): boolean;
  profileRequests: ProfileRequestService;
  proposalPersistence(botId: string, threadId: string, opensCard?: boolean): { ok: false; status: number; error: string; } | { ok: true; status?: undefined; error?: undefined; };
  registry: ProviderRegistry;
  roomFeedsBot(group: GroupRecord, bot: Pick<BotRecord, "visibility">): boolean;
  roomPostEligibility(bot: BotRecord, group: GroupRecord): { ok: true; } | { ok: false; status: number; error: string; };
  routineRequests: RoutineRequestService;
  routineTimeZone(): string;
  routines(): RoutineManager | null;
  store: Store;
  teamMemoryRequests: Pick<ReturnType<typeof createTeamMemoryRequests>, "submit">;
  teamSetupRequests: TeamSetupRequestService;
  webhookIngressStatus(): { error?: string | undefined; available: boolean; baseUrl: string; };
  webhookRequests: WebhookRequestService;
  webhooks: WebhookManager;
}

/** How long a trigger change waits for its script's test run, so the bot reads the result in the same turn. */
const SCRIPT_TEST_WAIT_MS = 60_000;

export function createInternalRequestRoutes(deps: InternalRequestRouteDeps): InternalRouteHandler {
  const {
    appliesDirectly, connectorThread, internalCapabilityIsActive, liveTurnByThread, messageFileRootsForThread, modelRequests,
    outsideDrivenThread, profileRequests, proposalPersistence, registry, roomFeedsBot, roomPostEligibility, routineRequests,
    routineTimeZone, store, teamMemoryRequests, teamSetupRequests, webhookIngressStatus, webhookRequests, webhooks,
  } = deps;
  return async ({ req, res, url, path, method, auth, json, readBody }, { internalCapability, internalSender, readInternalBody, requireActiveInternalCapability }) => {
    const routines = deps.routines();
    if (method === "POST" && path === "/api/internal/attach-file") {
      const from = internalSender;
      const threadId = internalCapability.threadId;
      const source = connectorThread(from.id, threadId);
      if (!source) return json(res, 403, { error: "source conversation does not belong to sender" });
      const body = await readInternalBody();
      const requestedPath = typeof body.path === "string" ? body.path : "";
      const requestedName = typeof body.name === "string" ? body.name : undefined;
      try {
        const outcome = await attachForTurn(internalCapability, MAX_ATTACHED_FILES_PER_TURN, {
          save: () => {
            return saveBotAttachment({
              path: requestedPath,
              name: requestedName,
              // The attachment store is not a source: only the bot's own files are.
              roots: messageFileRootsForThread(from.id, threadId).filter((root) => root !== ATTACHMENTS_DIR),
              // Saved outside those folders this turn, never from the data dir, which holds every bot's memory and the app's state.
              ...(internalCapability.deliversSavedFiles && internalCapability.turnStartedAt !== undefined
                ? { savedThisTurn: { since: internalCapability.turnStartedAt, refuse: [DATA_DIR] } }
                : {}),
            });
          },
          stillLive: () => internalCapabilityIsActive(internalCapability) &&
            connectorThread(from.id, threadId) !== null,
          publish: (saved) => store.appendMessage(threadId, attachedFileLine(saved.attachment, liveTurnByThread.get(threadId),
            source.group ? { botId: from.id, name: from.name, color: from.color } : undefined)),
          discard: (saved) => deleteAttachment(saved.attachment.path),
        });
        if (outcome.status === "limit") {
          return json(res, 429, { error: `You already attached ${MAX_ATTACHED_FILES_PER_TURN} files this turn. Put the rest in one document or archive summary instead.` });
        }
        if (outcome.status === "ended") {
          return json(res, 409, { error: "This turn ended before the file could be attached, so nothing was posted." });
        }
        const { saved } = outcome;
        const label = saved.attachment.kind === "file"
          ? saved.attachment.name
          : (requestedName?.trim() || requestedPath.split(/[\\/]/).at(-1) || "image");
        return json(res, 200, { ok: true, name: label, bytes: saved.bytes });
      } catch (error) {
        const status = typeof (error as { status?: unknown }).status === "number" ? (error as { status: number }).status : 500;
        const message = status === 404
          ? `No file was found at ${requestedPath}. Save it under your working folder and pass its exact path.`
          : error instanceof Error ? error.message : "could not attach that file";
        return json(res, status, { error: message });
      }
    }
    if (method === "GET" && path === "/api/internal/rooms") {
      const from = internalSender;
      const fromThreadId = internalCapability.threadId;
      if (!connectorThread(from.id, fromThreadId)) {
        return json(res, 403, { error: "source conversation does not belong to sender" });
      }
      const rooms: Array<{ id: string; name: string; members: string[] }> = [];
      const unpostable: Array<{ name: string; reason: string }> = [];
      for (const group of store.groups) {
        if (group.dm || !group.memberIds.includes(from.id)) continue;
        const eligibility = roomPostEligibility(from, group);
        if (!eligibility.ok) {
          unpostable.push({ name: group.name, reason: eligibility.error });
          continue;
        }
        rooms.push({
          id: group.id,
          name: group.name,
          members: group.memberIds
            .map((id) => store.bot(id))
            .filter((member): member is BotRecord => Boolean(member))
            .map((member) => member.name),
        });
      }
      return json(res, 200, { rooms: rooms.slice(0, 50), unpostable: unpostable.slice(0, 50) });
    }
    if (method === "GET" && path === "/api/internal/triggers") {
      if (!connectorThread(internalSender.id, internalCapability.threadId)) return json(res, 403, { error: "source conversation does not belong to sender" });
      const target = triggerTarget(internalSender, url.searchParams.get("forBotId") ?? undefined, (id) => store.bot(id));
      if ("error" in target) return json(res, target.status, { error: target.error });
      const ownerId = target.forBot?.botId ?? internalSender.id;
      const listing = listTriggers({ botId: ownerId, triggerId: url.searchParams.get("triggerId") ?? undefined, routines: routines!.listRoutines(), webhooks: webhooks.list(), runs: routines!.listRuns(), timeZone: routineTimeZone(), now: Date.now() });
      const shown = listing.trigger;
      if (url.searchParams.get("includeAddress") !== "1" || !shown) return json(res, 200, listing);
      if (shown.kind !== "webhook") return json(res, 200, { ...listing, trigger: { ...shown, addressRefused: "Only an automation another app sends to (a webhook) has an address." } });
      const owner = store.bot(ownerId);
      const address = owner ? addressFor({ from: internalSender, owner, outsideDriven: outsideDrivenThread(internalCapability.threadId) }, webhooks, shown.id, webhookIngressStatus().baseUrl) : {};
      return json(res, 200, { ...listing, trigger: { ...shown, ...address } });
    }
    if (method === "POST" && path === "/api/internal/trigger-requests") {
      const from = internalSender;
      const fromThreadId = internalCapability.threadId;
      const owner = connectorThread(from.id, fromThreadId);
      if (!owner) return json(res, 403, { error: "source conversation does not belong to sender" });
      const request = parseTriggerRequest(await readInternalBody(), (id) => routines!.listRoutines().some((routine) => routine.id === id) ? "schedule" : "webhook");
      if (!request.ok) return json(res, 400, { error: request.error });
      const target = triggerTarget(from, request.forBotId, (id) => store.bot(id));
      if ("error" in target) return json(res, target.status, { error: target.error });
      const forBot = target.forBot;
      const persistence = proposalPersistence(from.id, fromThreadId, false);
      if (!persistence.ok) {
        return json(res, persistence.status, { error: persistence.error });
      }
      const sender = owner.group ? { botId: from.id, name: from.name, color: from.color } : undefined;
      if (request.kind === "webhook") {
        let applied: ReturnType<WebhookRequestService["submit"]>;
        try {
          applied = webhookRequests.submit({ botId: from.id, threadId: fromThreadId, operation: { ...request.operation, forBot }, from: sender, canCommit: () => internalCapabilityIsActive(internalCapability) });
        } catch (error) {
          return json(res, error instanceof WebhookRequestError ? error.status : (error as { status?: number }).status ?? 400, { error: error instanceof Error ? error.message : String(error) });
        }
        appendDecision(DATA_DIR, { threadId: fromThreadId, requestId: applied.requestId, botId: from.id, botName: from.name,
          tool: applied.action === "create" ? "create_trigger" : "manage_trigger", summary: applied.summary, decision: "auto-approved", source: "routine" });
        const hookOwner = store.bot(forBot?.botId ?? from.id);
        return json(res, 201, { ...applied, ...(applied.action === "create" && hookOwner ? addressFor({ from, owner: hookOwner, outsideDriven: outsideDrivenThread(fromThreadId) }, webhooks, applied.resultId, webhookIngressStatus().baseUrl) : {}) });
      }
      const proposedInput = { ...request.proposal, forBot };
      const proposed = await routineRequests.submit({
        botId: from.id,
        threadId: fromThreadId,
        proposal: proposedInput,
        from: sender,
        canCommit: () => internalCapabilityIsActive(internalCapability),
      });
      const proposedCard = store.messagesFor(fromThreadId).find((message) => message.id === proposed.messageId)?.card;
      appendDecision(DATA_DIR, {
        threadId: fromThreadId,
        requestId: proposed.requestId,
        botId: from.id,
        botName: from.name,
        tool: proposedCard?.tool,
          // Audit what the human was shown, not the shorter tool response the model got.
        summary: proposedCard?.subtitle ?? proposed.summary,
        decision: "auto-approved",
        source: proposed.appliedBy ?? "routine",
      });
      const scriptTest = proposed.result && routines ? await routines.scriptTestOf(proposed.result.resultId, SCRIPT_TEST_WAIT_MS) : undefined;
      return json(res, 201, { ...proposed, ...(scriptTest ? { scriptTest } : {}) });
    }
    if (method === "POST" && path === "/api/internal/run-outcome") {
      const parsed = z.object({ outcome: z.literal("failed"), reason: z.string().trim().min(1).max(500) }).safeParse(await readInternalBody());
      if (!parsed.success) return json(res, 400, { error: "report_run needs outcome \"failed\" and a reason" });
      const reported = routines?.reportRunFailed(internalCapability.threadId, internalSender.id, parsed.data.reason);
      if (!reported) return json(res, 409, { error: "This conversation is not an automation run that is under way, so there is no run to report on." });
      return json(res, 200, { ok: true });
    }
    if (method === "POST" && path === "/api/internal/team-memory") {
      const parsed = z.object({
        fromBotId: z.string().min(1).max(128),
        fromThreadId: z.string().min(1).max(128),
        kind: z.string(),
        key: z.string().max(240).optional(),
        name: z.string(),
        detail: z.string(),
        aliases: z.array(z.string()).optional(),
      }).strict().safeParse(await readInternalBody());
      if (!parsed.success) return json(res, 400, { error: "invalid team memory proposal" });
      const body = parsed.data;
      const from = store.bot(body.fromBotId);
      if (!from) return json(res, 403, { error: "unknown sender" });
      if (from.memoryEnabled === false) {
        return json(res, 403, { error: "memory is off for this bot, so team memory cannot be read or written" });
      }
      const owner = connectorThread(from.id, body.fromThreadId);
      if (!owner) return json(res, 403, { error: "source conversation does not belong to sender" });
      if (!sameAudience(from.visibility, undefined) || (owner.group && !roomFeedsBot(owner.group, from))) {
        return json(res, 403, { error: "restricted conversations cannot publish shared team memory; ask an admin to add it. A preference of the person's own goes in their About me with memory_update action=prefer." });
      }
      if (!(TEAM_MEMORY_KINDS as readonly string[]).includes(body.kind)) {
        return json(res, 400, { error: `kind must be one of ${TEAM_MEMORY_KINDS.join(", ")}` });
      }
      try {
        const input = { key: body.key, kind: body.kind as TeamMemoryKind, name: body.name, detail: body.detail, aliases: body.aliases };
        const submitted = teamMemoryRequests.submit(from, body.fromThreadId, Boolean(owner.group), input, appliesDirectly(from.id, body.fromThreadId));
        return json(res, submitted.status, submitted.body);
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }
    if (method === "POST" && path === "/api/internal/profile-requests") {
      const parsed = z.object({
        fromBotId: z.string().min(1).max(128),
        fromThreadId: z.string().min(1).max(128),
        forBotId: z.string().max(128).optional(),
        changes: z.unknown(),
        reason: z.unknown(),
      }).strict().safeParse(await readInternalBody());
      if (!parsed.success) return json(res, 400, { error: "invalid profile proposal" });
      const body = parsed.data;
      const from = store.bot(body.fromBotId);
      if (!from) return json(res, 403, { error: "unknown sender" });
      const owner = connectorThread(from.id, body.fromThreadId);
      if (!owner) return json(res, 403, { error: "source conversation does not belong to sender" });
      const targetBotId = body.forBotId?.trim() || from.id;
      const proposed = profileRequests.submit({
        botId: from.id,
        threadId: body.fromThreadId,
        targetBotId,
        changes: body.changes,
        reason: body.reason,
        from: owner.group ? { botId: from.id, name: from.name, color: from.color } : undefined,
      });
      appendDecision(DATA_DIR, {
        threadId: body.fromThreadId, requestId: proposed.requestId, botId: from.id, botName: from.name,
        tool: "update_profile", summary: proposed.detail, decision: proposed.state === "applied" ? "auto-approved" : "card-shown",
        source: proposed.state === "applied" ? proposed.appliedBy ?? "full-access" : "profile",
      });
      return json(res, 201, proposed);
    }
    if (method === "POST" && path === "/api/internal/model-requests") {
      const parsed = z.object({
        fromBotId: z.string().min(1).max(128),
        fromThreadId: z.string().min(1).max(128),
        forBotId: z.string().max(128).optional(),
        modelSelection: z.unknown(),
        reason: z.unknown(),
      }).strict().safeParse(await readInternalBody());
      if (!parsed.success) return json(res, 400, { error: "invalid model proposal" });
      const body = parsed.data;
      const from = store.bot(body.fromBotId);
      if (!from) return json(res, 403, { error: "unknown sender" });
      const owner = connectorThread(from.id, body.fromThreadId);
      if (!owner) return json(res, 403, { error: "source conversation does not belong to sender" });
      const proposed = modelRequests.submit({
        botId: from.id,
        threadId: body.fromThreadId,
        targetBotId: body.forBotId?.trim() || from.id,
        selection: body.modelSelection,
        reason: body.reason,
        from: owner.group ? { botId: from.id, name: from.name, color: from.color } : undefined,
      });
      appendDecision(DATA_DIR, {
        threadId: body.fromThreadId, requestId: proposed.requestId, botId: from.id, botName: from.name,
        tool: "update_model", summary: proposed.detail, decision: proposed.state === "applied" ? "auto-approved" : "card-shown",
        source: proposed.state === "applied" ? proposed.appliedBy ?? "full-access" : "model",
      });
      return json(res, 201, proposed);
    }
    if (await dispatchRoutes([createInternalTeamRoutes({ bot: () => store.bot(internalCapability.botId), requireActive: requireActiveInternalCapability,
      bots: () => store.bots, instances: () => registry.describe() })], { req, res, url, path, method, auth, json, readBody })) return;
    if (method === "POST" && path === "/api/internal/team-setup-requests") {
      const parsed = z.object({ fromBotId: z.string().optional(), fromThreadId: z.string().optional(), plan: z.unknown() }).strict().safeParse(await readInternalBody());
      if (!parsed.success) return json(res, 400, { error: "Invalid team setup request" });
      const requester = store.bot(internalCapability.botId)!;
      const owner = connectorThread(requester.id, internalCapability.threadId);
      if (!owner) return json(res, 403, { error: "Source conversation no longer belongs to the requesting bot" });
      const proposed = await teamSetupRequests.submit({ botId: requester.id, threadId: internalCapability.threadId, plan: parsed.data.plan,
        canCommit: () => internalCapabilityIsActive(internalCapability),
        ...(owner.group ? { from: { botId: requester.id, name: requester.name, color: requester.color } } : {}) });
      if (proposed.state === "applied" || proposed.state === "pending") appendDecision(DATA_DIR, { threadId: internalCapability.threadId, requestId: proposed.requestId, botId: requester.id,
        tool: "set_up_team", summary: proposed.detail, decision: proposed.state === "applied" ? "auto-approved" : "card-shown",
        source: "appliedBy" in proposed ? proposed.appliedBy : "profile" });
      return json(res, 201, proposed);
    }
    if (method === "POST" && path === "/api/internal/bot-deletion-requests") {
      const parsed = z.object({ fromBotId: z.string().optional(), fromThreadId: z.string().optional(), targetBotId: z.string().min(1), reason: z.string().trim().min(1).max(500) }).strict().safeParse(await readInternalBody());
      if (!parsed.success) return json(res, 400, { error: "An exact bot id and deletion reason are required" });
      const requester = store.bot(internalCapability.botId)!;
      const owner = connectorThread(requester.id, internalCapability.threadId);
      if (!owner) return json(res, 403, { error: "Source conversation no longer belongs to the requesting bot" });
      const proposed = await teamSetupRequests.submitDeletion({ botId: requester.id, threadId: internalCapability.threadId, targetBotId: parsed.data.targetBotId, reason: parsed.data.reason,
        canCommit: () => internalCapabilityIsActive(internalCapability),
        ...(owner.group ? { from: { botId: requester.id, name: requester.name, color: requester.color } } : {}) });
      if (proposed.state === "applied" || proposed.state === "pending") appendDecision(DATA_DIR, { threadId: internalCapability.threadId, requestId: proposed.requestId, botId: requester.id,
        tool: "delete_bot", summary: proposed.detail, decision: proposed.state === "applied" ? "auto-approved" : "card-shown",
        source: "appliedBy" in proposed ? proposed.appliedBy : "profile" });
      return json(res, 201, proposed);
    }
    return PASS;
  };
}
