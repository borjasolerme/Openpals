// The routes behind a bot's Gmail draft card, wired to this server's store, connected apps and decision log.
import { connectorAccessDecision } from "../../shared/connector-scopes.ts";
import { emailDraftText } from "../../shared/email-draft.ts";
import type { CardAnswerer } from "../../shared/wire.ts";
import type { AppConfig } from "../config.ts";
import { appendDecision, withDecisionActor, type DecisionActor } from "../decision-log.ts";
import { createDraftActions, createGmailRunner } from "../email-draft-cards.ts";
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
}

export function createEmailDraftHost(deps: EmailDraftHostDeps) {
  const { store, cfg } = deps;
  const draftBot = (threadId: string, message: Message) => store.bot(message.from?.botId ?? store.botByThread(threadId)?.id ?? "");
  const drafts = createDraftActions({
    store,
    run: createGmailRunner((payload, transport, signal) => composio.relayMcp(cfg, payload as never, transport, undefined, signal)),
    // Security invariant: a person's own press sends; the bot's tool grants and outbound rule govern what it does alone.
    refusal: (threadId, message) => {
      const bot = draftBot(threadId, message);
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
  return createEmailDraftRoutes({
    drafts,
    threadVisible: deps.threadVisible,
    refusal: deps.refusal,
    answerer: deps.answerer,
    asActor: (auth, work) => withDecisionActor(deps.actor(auth), work),
  });
}
