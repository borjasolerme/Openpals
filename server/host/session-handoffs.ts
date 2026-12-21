import { Handoffs, isContextMessage } from "../delta-context.ts";
import type { Store } from "../store.ts";

/** What each native session was handed, kept on the task; a session the provider refused to continue is let go, so the
 * next turn starts a new one from the chat. */
export function createSessionHandoffs(store: Store): Handoffs {
  return new Handoffs({
    order: (threadId) => store.activePath(threadId).filter(isContextMessage).map((m) => m.id),
    read: (botId, threadId, instanceId) => store.taskByThread(botId, threadId)?.handedMessages?.[instanceId],
    write: (botId, threadId, instanceId, state) => store.setHandedMessages(botId, threadId, instanceId, state),
    invalidate: (botId, threadId, instanceId, session) => {
      const cursors = store.taskByThread(botId, threadId)?.resumeCursors;
      if (!cursors || cursors[instanceId] !== session) return;
      const next = { ...cursors }; delete next[instanceId];
      store.patchTask(botId, threadId, { resumeCursors: next });
    },
    replies: (threadId, turnId) => store.activePath(threadId)
      .filter((m) => m.role === "bot" && m.kind === "text" && !m.from && m.turnId === turnId).map((m) => m.id),
  });
}
