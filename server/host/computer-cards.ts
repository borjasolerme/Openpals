/** A chat's "use the computer I'm on" card: the connector card every client already draws, with source "computer". The
 * person's own desktop app lends that computer, then answers with which one it is; the conversation works there and the
 * turn that asked carries on. Only this conversation moves: the bot's routines and other chats stay where they work. */
import { randomUUID } from "node:crypto";

import type { ConnectorCardData } from "../../shared/connector-card.ts";
import type { WireMessage as Message } from "../../shared/wire.ts";
import type { RequestAuth } from "../request-auth.ts";
import { serverLine } from "../server-lines.ts";
import type { TaskPatch } from "../store.ts";

interface CardStore {
  messagesFor(threadId: string): readonly Message[];
  appendMessage(threadId: string, message: Omit<Message, "id" | "at">): Message;
  patchMessage(threadId: string, messageId: string, patch: Partial<Message>): unknown;
  patchTask(botId: string, threadId: string, patch: TaskPatch): unknown;
}

export interface ComputerCardDeps {
  store: CardStore;
  /** This server takes lending now: nobody but its owner signs in here. */
  accepted(): boolean;
  computer(id: string): { name: string; online: boolean } | null;
  language(threadId: string): string | undefined;
  /** Answers the turn parked on this card; false while no turn waits on it. */
  answer(threadId: string, messageId: string, text: string): boolean;
  /** A newer card replaced `from`: a turn parked on it waits on `to`. */
  followCard(threadId: string, from: string, to: string): void;
  threadVisible(auth: RequestAuth, threadId: string): boolean;
}

type ComputerCard = Message & { connector: ConnectorCardData };
type Reply = { status: number; body: Record<string, unknown> };

export const isComputerCard = (message: Message | undefined): message is ComputerCard =>
  message?.kind === "connector" && message.connector?.source === "computer";

const REASON_MAX = 240;
const connectedText = (name: string, files: boolean) =>
  `Openpals computer update: the person let you use ${name}, the computer they are on, in this conversation. Its tools are yours from this turn.${files
    ? " Look at the folders and drives they lent there first."
    : ""} Continue the task that paused for it. Do not ask for the computer again.`;
const DECLINED = "Openpals computer update: the person did not let you use their computer. Continue without it if you can, or say briefly what you could not do. Do not ask again in this conversation unless they bring it up.";

export function createComputerCards(deps: ComputerCardDeps) {
  const { store } = deps;
  const find = (threadId: string, id: string): ComputerCard | null => {
    const message = store.messagesFor(threadId).find((row) => row.id === id);
    return isComputerCard(message) ? message : null;
  };
  const patch = (threadId: string, id: string, connector: Partial<ConnectorCardData>) => {
    const card = find(threadId, id);
    if (card) store.patchMessage(threadId, id, { connector: { ...card.connector, ...connector } });
  };

  /** What a turn that parked after the person already answered hears; null while there is nothing to hear. */
  const parkedAnswer = (card: ConnectorCardData): string | null => {
    if (card.superseded || card.resumed) return null;
    if (card.status === "connected") return connectedText(card.label, card.files === true);
    return card.dismissed ? DECLINED : null;
  };

  const hear = (threadId: string, id: string): boolean => {
    const card = find(threadId, id);
    const text = card && parkedAnswer(card.connector);
    if (!text || !deps.answer(threadId, id, text)) return false;
    patch(threadId, id, { resumed: true });
    return true;
  };

  function use(botId: string, threadId: string, card: ComputerCard, computerId: unknown): Reply {
    const { connector } = card;
    if (connector.status === "connected") return { status: 200, body: { resumed: hear(threadId, card.id) || connector.resumed === true } };
    if (connector.dismissed || connector.stopped) return { status: 409, body: { error: "This request was set aside. Ask the bot again." } };
    const computer = typeof computerId === "string" ? deps.computer(computerId) : null;
    if (!computer) return { status: 404, body: { error: "No such computer" } };
    if (!computer.online) return { status: 409, body: { error: `${computer.name} is not connected now.` } };
    store.patchTask(botId, threadId, { lentComputerId: computerId as string, surface: "cloud", surfaceSource: "user" });
    patch(threadId, card.id, { status: "connected", label: computer.name, computerId: computerId as string, error: undefined });
    return { status: 200, body: { resumed: hear(threadId, card.id) } };
  }

  return {
    /** Shows the person the card. An earlier open one in this conversation is set aside, so the chat shows one. */
    request(at: { bot: { name: string }; threadId: string }, ask: { reason?: unknown; files?: unknown }): { posted: true } | { status: number; error: string } {
      if (!deps.accepted()) return { status: 409, error: "This server does not take its people's own computers, because more than one person signs in here. Work without it." };
      const replaced = store.messagesFor(at.threadId).filter((old) => isComputerCard(old)
        && !old.connector.dismissed && !old.connector.stopped && old.connector.status !== "connected");
      for (const old of replaced) patch(at.threadId, old.id, { dismissed: true, superseded: true });
      const language = deps.language(at.threadId);
      const reason = typeof ask.reason === "string" ? ask.reason.replace(/\s+/gu, " ").trim().slice(0, REASON_MAX) : "";
      const card = store.appendMessage(at.threadId, {
        role: "bot", kind: "connector", text: serverLine(language, "server.computer.card", { bot: at.bot.name }),
        connector: {
          source: "computer", slug: "computer", label: serverLine(language, "server.computer.label"), status: "required",
          resumeKey: `computer-${randomUUID()}`, description: reason, ...(ask.files === true ? { files: true } : {}),
        },
      });
      for (const old of replaced) deps.followCard(at.threadId, old.id, card.id);
      return { posted: true };
    },

    /** The card's resume (which names the computer) and dismiss, as the connector-card routes take them. */
    route(action: string, method: string, at: { auth: RequestAuth; botId: string; threadId: string; message: Message; computerId: unknown }): Reply {
      const card = at.message;
      if (!isComputerCard(card) || !deps.threadVisible(at.auth, at.threadId)) return { status: 404, body: { error: "no such connection request" } };
      if (action === "status" && method === "GET") return { status: 200, body: { connected: card.connector.status === "connected", pending: false, status: card.connector.status } };
      if (method !== "POST") return { status: 405, body: { error: "method not allowed" } };
      if (action === "authorize") return { status: 409, body: { error: serverLine(deps.language(at.threadId), "server.computer.openThere") } };
      if (action === "dismiss") {
        patch(at.threadId, card.id, { dismissed: true });
        hear(at.threadId, card.id);
        return { status: 200, body: { dismissed: true } };
      }
      if (!deps.accepted() || !at.auth.scopes.includes("admin")) return { status: 403, body: { error: "Only this server's owner can lend a computer." } };
      return use(at.botId, at.threadId, card, at.computerId);
    },

    parkedAnswer,
  };
}

export type ComputerCards = ReturnType<typeof createComputerCards>;
