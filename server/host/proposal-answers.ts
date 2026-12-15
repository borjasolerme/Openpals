import type { ServerResponse } from "node:http";
import { appendDecision } from "../decision-log.ts";
import type { WireBot } from "../../shared/wire.ts";
import { DATA_DIR } from "../config.ts";
import type { BotRecord, Store } from "../store.ts";
import type { RoutineRequestService } from "../routine-requests.ts";
import { awaitsScriptApproval } from "../../shared/routine-request.ts";
import type { createTeamMemoryRequests } from "../team-memory-requests.ts";
import type { ProfileRequestService } from "../profile-requests.ts";
import type { ModelRequestService } from "../model-requests.ts";
import type { TeamSetupRequestService } from "../team-setup-requests.ts";
import type { TeamSetupRequest } from "../../shared/team-setup.ts";
import type { OutboundRequestService } from "../outbound-requests.ts";
import { json } from "../harness/http.ts";

export interface ProposalAnswersDeps {
  answerCardNode(threadId: string, messageId: string, text: string): boolean;
  broadcast(payload: Record<string, unknown>, options?: { adminOnly?: boolean; }): void;
  modelRequests: ModelRequestService;
  outboundRequests: OutboundRequestService;
  profileRequests: ProfileRequestService;
  routineRequests: RoutineRequestService;
  store: Store;
  teamMemoryRequests: ReturnType<typeof createTeamMemoryRequests>;
  teamSetupDecisionText(request: TeamSetupRequest): string;
  teamSetupRequests: TeamSetupRequestService;
  wireBot(bot: BotRecord): WireBot;
}

export function createProposalAnswers(deps: ProposalAnswersDeps) {
  const {
    answerCardNode, broadcast, modelRequests, outboundRequests, profileRequests, routineRequests, store, teamMemoryRequests, teamSetupDecisionText,
    teamSetupRequests, wireBot,
  } = deps;

  function resolveAndSendTrust(res: ServerResponse, threadId: string, requestId: string, behavior: "allow" | "deny" | "answer"): boolean {
    const remembered = teamMemoryRequests.resolve(threadId, requestId, behavior);
    if (remembered) {
      json(res, 200, remembered);
      return true;
    }
    const outboundCard = store.messagesFor(threadId).find(
      (message) => message.card?.requestId === requestId && message.card.outboundRequest,
    );
    if (outboundCard?.card?.outboundRequest) {
      const outboundBot = outboundCard.from?.botId ? store.bot(outboundCard.from.botId) : store.botByThread(threadId);
      const result = outboundRequests.resolve({ threadId, requestId, behavior });
      if (!result.claimed) {
        if (!outboundCard.card.answered) {
          store.patchMessage(threadId, outboundCard.id, { card: { ...outboundCard.card, answered: "unavailable", dismissed: true } });
        }
        json(res, 200, { ok: true, outcome: "unavailable" });
        return true;
      }
      if (result.state === "already_settled") {
        json(res, 200, { ok: true, outcome: result.behavior === "allow" ? "allowed-once" : "rejected", alreadySettled: true });
        return true;
      }
      store.patchMessage(threadId, outboundCard.id, {
        card: { ...outboundCard.card, answered: result.state === "allowed" ? "allow" : "deny" },
      });
      appendDecision(DATA_DIR, {
        threadId, requestId, botId: outboundBot?.id, botName: outboundBot?.name,
        tool: outboundCard.card.tool, summary: outboundCard.card.subtitle,
        decision: result.state === "allowed" ? "user-approved" : "user-denied", source: "user",
      });
      json(res, 200, { ok: true, outcome: result.state === "allowed" ? "allowed-once" : "rejected" });
      return true;
    }
    return false;
  }

  async function resolveAndSendTeamSetup(res: ServerResponse, args: { botId: string; threadId: string; requestId: string; behavior: string }, ownerReview: boolean): Promise<boolean> {
    const card = store.messagesFor(args.threadId).find((item) => item.card?.requestId === args.requestId && item.card.teamSetupRequest)?.card;
    if (!card) return false;
    if (args.behavior === "allow" && !ownerReview) { json(res, 403, { error: "Approve team setup or deletion from the desktop app or a paired Full-access device. In a local browser, wait until every bot is idle." }); return true; }
    const resolved = await teamSetupRequests.resolve(args);
    if (!resolved) return false;
    if (!resolved.duplicate) {
      appendDecision(DATA_DIR, { threadId: args.threadId, requestId: args.requestId, botId: args.botId, tool: card.tool,
        summary: card.subtitle, decision: resolved.result.state === "applied" ? "user-approved" : "user-denied", source: "user" });
    }
    const current = store.messagesFor(args.threadId).find((item) => item.id === resolved.messageId);
    if (current?.card?.teamSetupRequest?.result && !current.card.teamSetupRequest.resumed) {
      if (answerCardNode(args.threadId, current.id, teamSetupDecisionText(resolved.request))) {
        store.patchMessage(args.threadId, current.id, { card: { ...current.card, teamSetupRequest: { ...current.card.teamSetupRequest, resumed: true } } });
      }
    }
    json(res, 200, { ok: true, outcome: resolved.result.state === "applied" ? "allowed-once" : "rejected", result: resolved.result, alreadySettled: resolved.duplicate });
    return true;
  }

  function sendRoutineResolution(
    res: ServerResponse,
    result: ReturnType<RoutineRequestService["resolve"]>,
  ): boolean {
    if (!result.claimed) return false;
    if (result.state === "invalid") {
      json(res, result.status, { error: result.error });
      return true;
    }
    if (result.state === "already_settled") {
      json(res, 200, {
        ok: true,
        outcome: result.behavior === "allow" ? "allowed-once" : result.behavior === "deny" ? "rejected" : "unavailable",
        alreadySettled: true,
      });
      return true;
    }
    if (result.state === "denied") {
      json(res, 200, { ok: true, outcome: "rejected" });
      return true;
    }
    json(res, 200, {
      ok: true,
      outcome: "allowed-once",
      routineAction: result.action,
      resultId: result.resultId,
    });
    return true;
  }
  /** Routine changes apply on their own since Triggers v2; a card left open from before is expired, never confirmed. A bot's
   * routine script waits on its card until the person confirms it. */
  function resolveAndSendRoutine(res: ServerResponse, args: { botId: string; botName?: string; threadId: string; requestId: string; behavior: string }): boolean {
    const message = store.messagesFor(args.threadId).find((candidate) => candidate.card?.requestId === args.requestId && candidate.card.routineRequest);
    if (!message?.card) return false;
    if (message.card.answered) return sendRoutineResolution(res, { claimed: true, state: "already_settled", behavior: message.card.answered });
    if (awaitsScriptApproval(message.card.routineRequest)) return sendRoutineResolution(res, routineRequests.resolve(args));
    store.patchMessage(args.threadId, message.id, { card: { ...message.card, expired: true, options: [] } });
    json(res, 410, { error: "This routine request is from before triggers applied on their own. Ask the bot again and it will set it up directly." });
    return true;
  }
  function resolveAndSendProfile(
    res: ServerResponse,
    args: { botId: string; botName?: string; threadId: string; requestId: string; behavior: string },
  ): boolean {
    const card = store.messagesFor(args.threadId).find(
      (message) => message.card?.requestId === args.requestId && message.card.profileRequest,
    )?.card;
    if (!card) return false;
    const result = profileRequests.resolve(args);
    if (!result.claimed) return false;
    if (result.state === "applied" || result.state === "denied") {
      appendDecision(DATA_DIR, {
        threadId: args.threadId, requestId: args.requestId, botId: args.botId, botName: args.botName,
        tool: "update_profile", summary: card.subtitle,
        decision: result.state === "applied" ? "user-approved" : "user-denied", source: "user",
      });
    }
    if (result.state === "applied") {
      const target = store.bot(result.targetBotId);
      if (target) broadcast({ kind: "bot", bot: wireBot(target) });
      json(res, 200, {
        ok: true, outcome: "allowed-once", profileFields: result.fields,
        ...(result.settlementPending ? { settlementPending: true, message: result.message } : {}),
      });
      return true;
    }
    if (result.state === "invalid") { json(res, result.status, { error: result.error }); return true; }
    if (result.state === "already_settled") {
      json(res, 200, { ok: true, outcome: result.behavior === "allow" ? "allowed-once" : "rejected", alreadySettled: true });
      return true;
    }
    json(res, 200, { ok: true, outcome: "rejected" });
    return true;
  }

  function resolveAndSendModel(
    res: ServerResponse,
    args: { botId: string; botName?: string; threadId: string; requestId: string; behavior: string },
  ): boolean {
    const card = store.messagesFor(args.threadId).find(
      (message) => message.card?.requestId === args.requestId && message.card.modelRequest,
    )?.card;
    if (!card) return false;
    const result = modelRequests.resolve(args);
    if (!result.claimed) return false;
    if (result.state === "applied" || result.state === "denied") {
      appendDecision(DATA_DIR, {
        threadId: args.threadId, requestId: args.requestId, botId: args.botId, botName: args.botName,
        tool: "update_model", summary: card.subtitle,
        decision: result.state === "applied" ? "user-approved" : "user-denied", source: "user",
      });
    }
    if (result.state === "applied") {
      const target = store.bot(result.targetBotId);
      if (target) broadcast({ kind: "bot", bot: wireBot(target) });
      json(res, 200, {
        ok: true, outcome: "allowed-once",
        ...(result.settlementPending ? { settlementPending: true, message: result.message } : {}),
      });
      return true;
    }
    if (result.state === "invalid") { json(res, result.status, { error: result.error }); return true; }
    if (result.state === "already_settled") {
      json(res, 200, { ok: true, outcome: result.behavior === "allow" ? "allowed-once" : "rejected", alreadySettled: true });
      return true;
    }
    json(res, 200, { ok: true, outcome: "rejected" });
    return true;
  }

  return { resolveAndSendTrust, resolveAndSendTeamSetup, resolveAndSendRoutine, resolveAndSendProfile, resolveAndSendModel };
}
