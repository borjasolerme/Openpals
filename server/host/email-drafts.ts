// The routes behind a bot's Gmail draft card, wired to this server's store, connected apps, the person's own MCP servers
// and the decision log.
import { connectorAccessDecision } from "../../shared/connector-scopes.ts";
import { emailDraftText } from "../../shared/email-draft.ts";
import type { CardAnswerer } from "../../shared/wire.ts";
import type { AppConfig } from "../config.ts";
import { appendDecision, withDecisionActor, type DecisionActor } from "../decision-log.ts";
import type { ChatApps } from "../chat-apps.ts";
import type { ChatAppsMcp } from "../chat-apps-mcp.ts";
import {
  createDraftActions, createGmailRunner, createServerGmailRunner, draftWritesFrom, recordDraftWrites,
} from "../email-draft-cards.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createEmailDraftRoutes } from "../routes/email-drafts.ts";
import type { Message, Store } from "../store.ts";
import * as composio from "../composio.ts";

export interface EmailDraftHostDeps {
  store: Store;
  cfg: AppConfig;
  dataDir: string;
  threadVisible(auth: RequestAuth, threadId: string): boolean;
  refusal(auth: RequestAuth, threadId: string): string | null;
  answerer(auth: RequestAuth): CardAnswerer;
  actor(auth: RequestAuth): DecisionActor;
  apps: Pick<ChatApps, "recordConnectorCall">;
  mcp: Pick<ChatAppsMcp, "ownsServer" | "connectorServer">;
}

const PRESS_TIMEOUT_MS = 60_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function createEmailDraftHost(deps: EmailDraftHostDeps) {
  const { store, cfg } = deps;
  const draftBot = (threadId: string, message: Message) => store.bot(message.from?.botId ?? store.botByThread(threadId)?.id ?? "");
  const viaConnectedApps = createGmailRunner((payload, transport, signal) => composio.relayMcp(cfg, payload as never, transport, undefined, signal));
  const viaOwnServer = createServerGmailRunner(async (card, { threadId, message }) => {
    const bot = draftBot(threadId, message);
    const server = bot && card.server ? await deps.mcp.connectorServer(bot.id, card.server, AbortSignal.timeout(PRESS_TIMEOUT_MS)) : null;
    if (!server) throw new Error(`${card.server} is no longer one of ${bot?.name ?? "this bot"}'s MCP servers.`);
    return server;
  });
  const drafts = createDraftActions({
    store,
    run: (slug, args, card, at) => (card.server ? viaOwnServer : viaConnectedApps)(slug, args, card, at),
    // Security invariant: a person's own press sends; the bot's tool grants and outbound rule govern what it does alone.
    refusal: (threadId, message) => {
      const bot = draftBot(threadId, message);
      if (message.emailDraft?.server) return bot ? null : "The bot that wrote this draft is gone.";
      if (!bot || bot.composio === false || !composio.configured(cfg)) return "Connected apps are off for this bot.";
      return connectorAccessDecision(bot.connectorScopes, [{ slug: "GMAIL_SEND_DRAFT" }]).ok ? null : `${bot.name} may no longer write to Gmail.`;
    },
    decided: (press, message, card, tool) => {
      const bot = draftBot(press.threadId, message);
      appendDecision(deps.dataDir, {
        threadId: press.threadId, ...(bot ? { botId: bot.id, botName: bot.name } : {}), tool,
        summary: emailDraftText(card), decision: "user-approved", source: "user",
      });
    },
  });
  // Known open risk: a report comes from the bot's own MCP gate, so a card is only as true as that report. The bot
  // could reach Gmail through that server without any card, so a forged card gains it nothing it lacked.
  deps.apps.recordConnectorCall = ({ bot, threadId, input }) => {
    const { server, call, result } = input;
    if (typeof server !== "string" || !isRecord(call) || typeof call.name !== "string" || !isRecord(result) || !Array.isArray(result.content)) {
      return { ok: false, status: 400, error: "connector_call takes {server, call: {name, arguments}, result}." };
    }
    if (!deps.mcp.ownsServer(bot.id, server)) return { ok: false, status: 404, error: "That server is not one of this bot's." };
    const ids = recordDraftWrites(store, threadId, draftWritesFrom(call.name, call.arguments, { result }), {
      server, ...(store.groupByThread(threadId) ? { from: { botId: bot.id, name: bot.name, color: bot.color } } : {}),
    });
    const last = ids.at(-1);
    return last ? { ok: true, messageId: last } : { ok: false, status: 400, error: "That call made no card." };
  };
  return createEmailDraftRoutes({
    drafts,
    threadVisible: deps.threadVisible,
    refusal: deps.refusal,
    answerer: deps.answerer,
    asActor: (auth, work) => withDecisionActor(deps.actor(auth), work),
  });
}
