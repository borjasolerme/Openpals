import { useEffect, useState } from "react";
import { parseChatLink } from "@/lib/chat-links";
import { openMessage } from "@/lib/open-message";
import { openBot, openThread } from "@/state/store";
import type { Action, AppState } from "@/state/store-types";

/** Security: a link from outside the app only navigates. A bot's link opens its chat; a room's opens the room. */
export function openChatLink(dispatch: (action: Action) => void, link: string, state: AppState): boolean {
  const address = parseChatLink(link);
  const threadId = address?.threadId;
  const holds = (owner: { threadId: string; tasks?: ReadonlyArray<{ threadId: string }> }) =>
    threadId !== undefined && (owner.threadId === threadId || (owner.tasks ?? []).some((task) => task.threadId === threadId));
  const rooms = state.groups.filter((group) => !group.dm);
  const room = rooms.find(holds) ?? (address?.botId ? rooms.find((group) => group.id === address.botId) : undefined);
  const bot = room ? undefined : address?.botId ? state.bots.find((candidate) => candidate.id === address.botId) : state.bots.find(holds);
  const owner = room ?? bot;
  if (owner && threadId && address?.messageId && holds(owner)) {
    void openMessage({ botId: owner.id, threadId, messageId: address.messageId }, state, dispatch);
    return true;
  }
  if (bot) {
    openBot(dispatch, bot);
    return true;
  }
  if (room) {
    if (threadId && holds(room)) openThread(dispatch, { botId: room.id, threadId }, state);
    else dispatch({ type: "select", id: room.id });
    return true;
  }
  if (state.activeView !== "chat" && state.selectedId) dispatch({ type: "select", id: state.selectedId });
  dispatch({ type: "notice", notice: { kind: address && !threadId ? "bot-gone" : "thread-gone", botName: null } });
  return false;
}

export function useExternalChatLinks(state: AppState, dispatch: (action: Action) => void): void {
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => window.ogb?.onChatLink?.(setLink), []);
  useEffect(() => {
    if (!link || !state.hydrated) return;
    setLink(null);
    if (state.appSettingsOpen) dispatch({ type: "toggleAppSettings", open: false });
    if (state.shortcutsOpen) dispatch({ type: "toggleShortcuts", open: false });
    openChatLink(dispatch, link, state);
  }, [link, state, dispatch]);
}
