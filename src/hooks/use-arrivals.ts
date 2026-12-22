import { useMemo, useRef } from "react";
import type { Message } from "@/state/store-types";

/** One key for a sent message through its life: the row drawn while it sends becomes the server's copy in place. */
export const messageRowKey = (message: Pick<Message, "id" | "sendId">): string => message.sendId ?? message.id;

/** More than this at once is a conversation catching up, not messages arriving. */
const ARRIVE_TOGETHER = 4;

/** The rows added at the end while this conversation is open, so they can play in; what was there on opening does not. */
export function useArrivals(conversation: string, messages: readonly Message[]): ReadonlySet<string> {
  const track = useRef<{ conversation: string | null; last: string; arrived: ReadonlySet<string> }>({ conversation: null, last: "", arrived: new Set() });
  return useMemo(() => {
    const last = messages.at(-1);
    const lastKey = last ? messageRowKey(last) : "";
    const before = track.current;
    if (before.conversation !== conversation) {
      track.current = { conversation, last: lastKey, arrived: new Set() };
    } else if (before.last !== lastKey) {
      const at = before.last ? messages.findLastIndex((message) => messageRowKey(message) === before.last) : -1;
      const added = at >= 0 ? messages.slice(at + 1) : last?.id.startsWith("optimistic-") ? [last] : [];
      track.current = {
        conversation,
        last: lastKey,
        arrived: added.length > 0 && added.length <= ARRIVE_TOGETHER ? new Set([...before.arrived, ...added.map(messageRowKey)]) : before.arrived,
      };
    }
    return track.current.arrived;
  }, [conversation, messages]);
}
