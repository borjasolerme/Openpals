import { api } from "@/state/api";
import { optimisticMessageId } from "@/state/optimistic-send";
import { visibleMessages } from "@/state/snapshot-navigation";
import { MESSAGE_PAGE_SIZE } from "@/state/store";
import type { Message } from "@/state/store-types";
import { formatTranscriptMarkdown, type ExportTranscriptOptions } from "./export-transcript";
import { t } from "./i18n";

interface ConversationTranscriptOptions extends ExportTranscriptOptions {
  threadId: string;
  hasMore?: boolean;
  activeLeafId?: string | null;
}

type MessagePage = { messages?: Message[]; hasMore?: boolean };

/** Every stored row of a thread, oldest first, read page by page without touching the store's bounded cache. */
async function loadWholeThread(threadId: string): Promise<Message[]> {
  const messages: Message[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await api<MessagePage>(
      `/api/threads/${threadId}/messages?limit=${MESSAGE_PAGE_SIZE}${before ? `&before=${encodeURIComponent(before)}` : ""}`,
    );
    const rows = page.messages ?? [];
    messages.unshift(...rows);
    if (!page.hasMore || rows.length === 0) return messages;
    before = rows[0]!.id;
  }
}

const isOptimistic = (message: Message): boolean => Boolean(message.sendId) && message.id === optimisticMessageId(message.sendId!);

/** The held optimistic rows the server has since stored, each by the id it was stored under. */
function confirmedSends(stored: readonly Message[], held: readonly Message[]): Map<string, string> {
  const storedBySend = new Map(stored.filter((message) => message.sendId && !isOptimistic(message)).map((message) => [message.sendId!, message.id]));
  const aliases = new Map<string, string>();
  for (const message of held) {
    const id = isOptimistic(message) ? storedBySend.get(message.sendId!) : undefined;
    if (id) aliases.set(message.id, id);
  }
  return aliases;
}

/**
 * The rows on screen at the click, with the stored history before them filled in: rows stored after the click stay out,
 * and a held row (streamed text, an unconfirmed send) wins over its stored copy.
 */
function historyAtClick(stored: readonly Message[], held: readonly Message[]): { messages: Message[]; aliases: Map<string, string> } {
  const aliases = confirmedSends(stored, held);
  const kept = new Map(held.filter((message) => !aliases.has(message.id)).map((message) => {
    const parentId = message.parentId ? aliases.get(message.parentId) : undefined;
    return [message.id, parentId ? { ...message, parentId } : message] as const;
  }));
  const persisted = new Set(held.filter((message) => !isOptimistic(message)).map((message) => message.id));
  let boundary = stored.findLastIndex((message) => persisted.has(message.id));
  const parent = held[0]?.parentId;
  if (boundary < 0 && parent && !aliases.has(parent)) boundary = stored.findIndex((message) => message.id === parent);
  if (boundary < 0) throw new Error(t("chat.export.historyGone"));
  const confirmedIds = new Set(aliases.values());
  const history = stored.filter((message, index) => index <= boundary || confirmedIds.has(message.id));
  const loaded = new Set(history.map((message) => message.id));
  return {
    messages: [...history.map((message) => kept.get(message.id) ?? message), ...[...kept.values()].filter((message) => !loaded.has(message.id))],
    aliases,
  };
}

/** The conversation as Markdown: the held rows alone when they are all of it, else the whole selected branch. */
export function conversationTranscript({ threadId, hasMore, activeLeafId, ...options }: ConversationTranscriptOptions): string | Promise<string> {
  if (!hasMore) return formatTranscriptMarkdown(options);
  return loadWholeThread(threadId).then((stored) => {
    const { messages, aliases } = historyAtClick(stored, options.messages);
    const leaf = activeLeafId ? aliases.get(activeLeafId) ?? activeLeafId : activeLeafId;
    if (leaf && !messages.some((message) => message.id === leaf)) throw new Error(t("chat.export.branchGone"));
    return formatTranscriptMarkdown({ ...options, messages: visibleMessages({ messages, activeLeafId: leaf }) });
  });
}
