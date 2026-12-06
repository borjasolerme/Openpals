import { serverLine } from "../server-lines.ts";
import type { RoomMemberLock } from "../room-member-lock.ts";
import { applyHoldDirective, classifyHoldDirective, heldMemberLine, rememberHeldMessage } from "../room-holds.ts";
import { peerName } from "../peer-roster.ts";
import { GROUP_GOAL_WAIT_MAX_MS } from "../group-goal-run.ts";
import { type PersonName, speakerOf, transcriptText } from "../replies.ts";
import type { ProviderRegistry } from "../harness/registry.ts";
import { escapeNotes } from "../peer-provenance.ts";
import { lineNote } from "../provenance-label.ts";
import { mentionedBots } from "../store-rooms.ts";
import type { BotRecord, GroupRecord, Message, Store } from "../store.ts";
import type { GroupTurnOperation } from "./group-member-turn.ts";

export interface RoomMemberWaitsDeps {
  closeOpenApprovals(threadId: string): void;
  groupSpeakers: Map<string, { botId: string; name: string; color: string; since?: number; }>;
  heldInterrupts: Set<string>;
  roomMemberLock: RoomMemberLock;
  runningTurnInstance(bot: BotRecord | null | undefined, threadId: string): ReturnType<ProviderRegistry["get"]>;
  store: Store;
  threadLanguage(threadId: string): string | undefined;
}

export function createRoomMemberWaits(deps: RoomMemberWaitsDeps) {
  const { closeOpenApprovals, groupSpeakers, heldInterrupts, roomMemberLock, runningTurnInstance, store, threadLanguage } = deps;

  type GroupMemberBotAvailability = "ready" | "busy" | "unavailable" | "cancelled" | "timed_out";
  type GroupMemberBotWaitResult = Exclude<GroupMemberBotAvailability, "busy">;

  function groupMemberBotAvailability(botId: string, operation: GroupTurnOperation): GroupMemberBotAvailability {
    if (operation.cancelled || operation.cancellation.signal.aborted) return "cancelled";
    const bot = store.bot(botId);
    if (!bot || bot.hidden) return "unavailable";
    if (bot.busy || roomMemberLock.heldElsewhere(botId, operation.threadId)) return "busy";
    return "ready";
  }

  /** One synchronous step, so threads woken by the same release cannot all read the member as free. */
  function claimGroupMemberBot(botId: string, operation: GroupTurnOperation): GroupMemberBotAvailability {
    const availability = groupMemberBotAvailability(botId, operation);
    if (availability === "ready") roomMemberLock.claim(botId, operation.threadId);
    return availability;
  }

  async function waitForGroupMemberBot(
    bot: BotRecord,
    operation: GroupTurnOperation,
    onWaiting: (detail: string) => void,
  ): Promise<GroupMemberBotWaitResult> {
    operation.botIds.delete(bot.id);
    const initial = claimGroupMemberBot(bot.id, operation);
    if (initial !== "busy") return initial;
    onWaiting(`${bot.name} is finishing another conversation.`);

    return await new Promise((resolve) => {
      let settled = false;
      let unsubscribe = () => {};
      let unlockSubscription = () => {};
      const finish = (availability: GroupMemberBotWaitResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(waitCap);
        unsubscribe();
        unlockSubscription();
        operation.cancellation.signal.removeEventListener("abort", onAbort);
        resolve(availability);
      };
      const waitCap = setTimeout(() => finish("timed_out"), GROUP_GOAL_WAIT_MAX_MS);
      waitCap.unref?.();
      const check = () => {
        if (settled) return;
        const availability = claimGroupMemberBot(bot.id, operation);
        if (availability !== "busy") finish(availability);
      };
      const onAbort = () => finish("cancelled");
      unsubscribe = store.onChange((change) => {
        if (
          (change.type === "bot" && change.botId === bot.id) ||
          (change.type === "bot.deleted" && change.botId === bot.id)
        ) {
          check();
        }
      });
      // Another room thread handing the member back is not a store change.
      unlockSubscription = roomMemberLock.onRelease((botId) => {
        if (botId === bot.id) check();
      });
      operation.cancellation.signal.addEventListener("abort", onAbort, { once: true });
      // Close the read→subscribe race: the bot may have settled before the listener registered.
      check();
    });
  }

  function roomHeld(group: GroupRecord | null | undefined, botId: string): boolean {
    return Boolean(group && !group.dm && group.holds?.[botId]);
  }

  function roomThreadIds(group: GroupRecord): string[] {
    return [...new Set([group.threadId, ...(group.dm ? [] : store.groupTasks(group.id).map((task) => task.threadId))])];
  }

  function latestRoomTextId(threadId: string): string | undefined {
    return store.activePath(threadId).findLast((message) => message.kind === "text" && Boolean(message.text))?.id;
  }

  function noteHeldSkip(groupId: string, threadId: string, bot: BotRecord, messageId: string | undefined): void {
    const group = store.group(groupId);
    const hold = group?.holds?.[bot.id];
    if (!group || !hold) return;
    const heldMessages = messageId
      ? rememberHeldMessage(group.heldMessages, bot.id, { threadId, messageId })
      : group.heldMessages;
    store.patchGroup(groupId, {
      ...(heldMessages !== group.heldMessages ? { heldMessages } : {}),
      ...(hold.noted ? {} : { holds: { ...group.holds, [bot.id]: { ...hold, noted: true } } }),
    });
    if (hold.noted) return;
    store.appendMessage(threadId, {
      role: "bot",
      kind: "activity",
      from: { botId: bot.id, name: bot.name, color: bot.color },
      tool: { name: heldMemberLine(bot.name, threadLanguage(threadId)), ok: false },
    });
  }

  async function interruptHeldMember(groupId: string, botId: string): Promise<void> {
    const group = store.group(groupId);
    const bot = store.bot(botId);
    if (!group || !bot) return;
    for (const threadId of roomThreadIds(group)) {
      if (groupSpeakers.get(threadId)?.botId !== botId) continue;
      heldInterrupts.add(`${threadId}:${botId}`);
      await runningTurnInstance(bot, threadId)?.adapter.interruptTurn(threadId).catch(() => {});
      closeOpenApprovals(threadId);
    }
  }

  /** Applied at accept, before the message queues behind a busy room, so a stop reaches a member working now. */
  function applyRoomHoldsFromMessage(groupId: string, text: string, mentions?: readonly string[]): void {
    const group = store.group(groupId);
    if (!group || group.dm) return;
    const members = group.memberIds
      .map((id) => store.bot(id))
      .filter((bot): bot is BotRecord => Boolean(bot) && !bot!.hidden);
    const mentioned = mentionedBots(text, members, mentions).map((bot) => bot.id);
    const change = applyHoldDirective(group.holds, classifyHoldDirective(text, mentioned), members.map((bot) => bot.id), Date.now());
    if (!change.held.length && !change.released.length) return;
    store.patchGroup(groupId, { holds: change.holds });
    for (const botId of change.held) void interruptHeldMember(groupId, botId);
  }

  function setRoomHold(groupId: string, botId: string, held: boolean): GroupRecord | null {
    const group = store.group(groupId);
    if (!group || group.dm || !group.memberIds.includes(botId)) return null;
    const directive = held
      ? { hold: [botId], holdAll: false, release: [], releaseAll: false }
      : { hold: [], holdAll: false, release: [botId], releaseAll: false };
    const change = applyHoldDirective(group.holds, directive, group.memberIds, Date.now());
    if (change.held.length || change.released.length) store.patchGroup(groupId, { holds: change.holds });
    if (held) void interruptHeldMember(groupId, botId);
    return store.group(groupId) ?? null;
  }

  function heldReplayFor(groupId: string, threadId: string, botId: string, userName: PersonName, roomContext: string): { block: string; messageIds: string[] } {
    const entries = (store.group(groupId)?.heldMessages?.[botId] ?? []).filter((entry) => entry.threadId === threadId);
    if (!entries.length) return { block: "", messageIds: [] };
    const messages = store.messagesFor(threadId);
    const byId = new Map(messages.map((message) => [message.id, message]));
    const lines = entries.flatMap((entry) => {
      const message = byId.get(entry.messageId);
      if (!message?.text) return [];
      const speaker = message.role === "user" ? speakerOf(userName, message) : message.from ? peerName(message.from.name) : "Bot";
      const heldNote = lineNote(message, { shared: false, name: () => speaker }), line = `${heldNote ? `${heldNote}\n` : ""}${speaker}: ${escapeNotes(transcriptText(message, byId, userName)).slice(0, 1_000)}`;
      return roomContext.includes(line) ? [`${speaker}: (in the conversation above) ${escapeNotes(message.text).slice(0, 120)}`] : [line];
    });
    return {
      block: lines.length
        ? `\n\nYou were stopped (held) in this room and have just been brought back. While you were held, these messages were addressed to you:\n${lines.join("\n")}`
        : "",
      messageIds: entries.map((entry) => entry.messageId),
    };
  }

  function clearHeldReplay(groupId: string, botId: string, messageIds: readonly string[]): void {
    if (!messageIds.length) return;
    const group = store.group(groupId);
    const current = group?.heldMessages?.[botId];
    if (!group || !current) return;
    const remaining = current.filter((entry) => !messageIds.includes(entry.messageId));
    const heldMessages = { ...group.heldMessages };
    if (remaining.length) heldMessages[botId] = remaining;
    else delete heldMessages[botId];
    store.patchGroup(groupId, { heldMessages });
  }

  async function waitForChatRoomMember(
    operation: GroupTurnOperation,
    threadId: string,
    bot: BotRecord,
  ): Promise<"run" | "skip" | "stop"> {
    const language = threadLanguage(threadId), waitTool = {
      name: serverLine(language, "server.rooms.finishingElsewhere", { bot: bot.name }),
      spoken: serverLine(language, "server.rooms.finishingElsewhereSpoken", { bot: bot.name }),
    };
    let waitChip: Message | undefined;
    const availability = await waitForGroupMemberBot(bot, operation, () => {
      waitChip = store.appendMessage(threadId, {
        role: "bot",
        kind: "activity",
        from: { botId: bot.id, name: bot.name, color: bot.color },
        tool: waitTool,
      });
    });
    switch (availability) {
      case "ready":
        if (waitChip) store.patchMessage(threadId, waitChip.id, { tool: { ...waitTool, ok: true } });
        operation.botIds.add(bot.id);
        return "run";
      case "cancelled":
        return "stop";
      case "unavailable":
        store.appendMessage(threadId, {
          role: "bot",
          kind: "activity",
          from: { botId: bot.id, name: bot.name, color: bot.color },
          tool: { name: serverLine(language, "server.rooms.unavailable", { bot: bot.name }), ok: false },
        });
        return "skip";
      case "timed_out": {
        const minutes = Math.max(1, Math.round(GROUP_GOAL_WAIT_MAX_MS / 60_000));
        const name =
          serverLine(language, minutes === 1 ? "server.rooms.stayedBusy.one" : "server.rooms.stayedBusy.many", { bot: bot.name, count: minutes });
        if (waitChip) store.patchMessage(threadId, waitChip.id, { tool: { name, ok: false } });
        else {
          store.appendMessage(threadId, {
            role: "bot",
            kind: "activity",
            from: { botId: bot.id, name: bot.name, color: bot.color },
            tool: { name, ok: false },
          });
        }
        return "skip";
      }
    }
  }

  return { waitForGroupMemberBot, roomHeld, latestRoomTextId, noteHeldSkip, applyRoomHoldsFromMessage, setRoomHold, heldReplayFor, clearHeldReplay, waitForChatRoomMember };
}
