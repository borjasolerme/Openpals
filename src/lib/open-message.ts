import { api, MESSAGE_PAGE_SIZE } from "@/state/api";
import type { Action, AppState, Message } from "@/state/store-types";
import { openThread } from "@/state/thread-navigation";
import { rememberReplyDraft } from "@/lib/drafts";
import type { NotificationTarget } from "@/lib/notify";
import type { SearchHit } from "@/lib/search-hit";

async function loadThroughMessage(
  owner: { threadId: string; messages: Message[]; hasMore?: boolean },
  messageId: string,
  generation: number,
  dispatch: React.Dispatch<Action>,
): Promise<void> {
  if (!owner.hasMore || owner.messages.some((message) => message.id === messageId)) return;
  const older: Message[] = [];
  let before = owner.messages[0]?.id;
  let hasMore = true;
  let found = false;
  while (before && hasMore && !found) {
    const page = await api<{ messages?: Message[]; hasMore?: boolean }>(
      `/api/threads/${owner.threadId}/messages?limit=${MESSAGE_PAGE_SIZE}&before=${encodeURIComponent(before)}`,
    );
    const messages = page.messages ?? [];
    older.unshift(...messages);
    found = messages.some((message) => message.id === messageId);
    hasMore = Boolean(page.hasMore) && messages.length > 0;
    before = messages[0]?.id;
  }
  if (older.length) dispatch({ type: "olderMessages", threadId: owner.threadId, generation, messages: older, hasMore });
}

type Conversations = Pick<AppState, "bots" | "groups" | "transcriptGeneration">;

interface MessageAddress {
  botId?: string;
  groupId?: string;
  threadId: string;
  messageId: string;
  /** False: the message is on another branch of the conversation, which has to be opened. */
  onActivePath: boolean;
  matchText?: string;
}

export async function landOnMessage(target: MessageAddress, state: Conversations, dispatch: React.Dispatch<Action>): Promise<void> {
  const { threadId, messageId } = target;
  const ownerId = target.botId ?? target.groupId;
  const bot = target.botId ? state.bots.find((candidate) => candidate.id === target.botId) : undefined;
  const group = target.groupId ? state.groups.find((candidate) => candidate.id === target.groupId) : undefined;
  if (!ownerId || (!bot && !group)) throw new Error("That conversation is no longer available.");

  const switchAlone = bot && bot.threadId !== threadId ? bot : undefined;
  if (!switchAlone) dispatch({ type: "select", id: ownerId });
  if (group && group.threadId !== threadId) {
    const result = await api(`/api/groups/${group.id}/tasks/${threadId}`, { method: "POST" });
    if (result?.group) dispatch({ type: "groupPatched", group: result.group });
  }
  const open = bot?.threadId === threadId ? bot : group?.threadId === threadId ? group : undefined;
  if (open) await loadThroughMessage(open, messageId, state.transcriptGeneration[threadId] ?? 0, dispatch);
  if (bot && !target.onActivePath) {
    const branch = await api(`/api/bots/${bot.id}/active-branch`, { method: "POST", body: JSON.stringify({ messageId, threadId }) });
    if (branch?.activeLeafId) dispatch({ type: "threadActive", threadId, activeLeafId: branch.activeLeafId });
  }
  if (switchAlone) dispatch({ type: "switchTask", botId: switchAlone.id, threadId, whole: true });
  dispatch({ type: "focusMessage", threadId, messageId, ...(target.matchText === undefined ? {} : { matchText: target.matchText }) });
}

export function landOnSearchHit(hit: SearchHit, state: Conversations, dispatch: React.Dispatch<Action>): Promise<void> {
  return landOnMessage({ ...hit, matchText: hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength) }, state, dispatch);
}

/** Opens a conversation at the message a notification or an inbox row speaks of, with that message quoted in the composer. */
export async function openMessage(target: NotificationTarget, state: AppState, dispatch: React.Dispatch<Action>): Promise<void> {
  const { threadId, messageId } = target;
  const holds = (owner: { threadId: string; tasks?: ReadonlyArray<{ threadId: string }> }) =>
    owner.threadId === threadId || Boolean(owner.tasks?.some((task) => task.threadId === threadId));
  const group = state.groups.find(holds);
  const bot = group ? undefined : state.bots.find(holds);
  if (!messageId || (!group && !bot)) return void openThread(dispatch, target, state);
  rememberReplyDraft(threadId, messageId);
  try {
    await landOnMessage({ ...(group ? { groupId: group.id } : { botId: bot!.id }), threadId, messageId, onActivePath: true }, state, dispatch);
  } catch {
    openThread(dispatch, target, state);
  }
}
