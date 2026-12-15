import type { Message, Store } from "../store.ts";

const LINE_CHARS = 500;

export const oneLine = (text: string, limit: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
};

function conversationLines(messages: readonly Message[], since: number): string[] {
  return messages
    .filter((message) => message.at >= since && !message.automation && (!message.kind || message.kind === "text") && message.text?.trim())
    .map((message) => `${new Date(message.at).toISOString().slice(0, 16)} ${message.role === "user" ? "Person" : "Bot"}: ${oneLine(message.text!, message.role === "user" ? LINE_CHARS : LINE_CHARS / 2)}`);
}

export function botConversation(store: Store, botId: string, since: number): string[] {
  const bot = store.bot(botId);
  if (!bot) return [];
  const threads = new Set([bot.threadId, ...store.tasks(botId).filter((task) => !task.routineRunId && (task.askedAt ?? 0) >= since).map((task) => task.threadId)]);
  return [...threads].flatMap((threadId) => conversationLines(store.activePath(threadId), since)).sort();
}
