import { useCallback, useState, useSyncExternalStore } from "react";
import type { Message } from "@/state/store-types";
import { clearReplyDraft, rememberReplyDraft, replyDraft, subscribeReplies } from "@/lib/drafts";
import { canQuote } from "@/lib/replies";

/** The message the composer quotes. */
export function useReplyDraft<T extends Pick<Message, "id" | "kind" | "text" | "card">>(threadId: string, messages: T[]) {
  const replyId = useSyncExternalStore(subscribeReplies, () => replyDraft(threadId), () => replyDraft(threadId));
  const [picked, setPicked] = useState<T | null>(null);
  const listed = replyId ? messages.find((message) => message.id === replyId) : undefined;
  const message = listed ?? (picked?.id === replyId ? picked : null);
  const replyTo = message && canQuote(message) ? message : null;

  const selectReply = useCallback((next: T) => {
    setPicked(next);
    rememberReplyDraft(threadId, next.id);
  }, [threadId]);
  const clearReply = useCallback(() => clearReplyDraft(threadId), [threadId]);

  return { replyTo, selectReply, clearReply };
}
