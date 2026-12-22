import { useRef, type ReactNode } from "react";

import { botPreview, groupPreview, lastPreviewable } from "../sidebar-preview";
import { SidebarWorkingStep } from "../SidebarWorkingStep";
import type { StageConversation } from "./conversation";
import { useAdvancedMode } from "@/lib/interface-mode";
import { visibleMessages } from "@/state/snapshot-navigation";
import { useStore } from "@/state/store";
import type { Bot, Message } from "@/state/store-types";

/** Height the row takes above the composer. */
export const STATUS_ROOM = 42;
/** The free strip between the composer's top and the height kept clear for it. */
const COMPOSER_CLEARANCE_PX = 8;
const NO_MESSAGES: Message[] = [];

export type StageStatus = { kind: "step"; bot: Bot; last: Message | undefined } | { kind: "line"; text: string };

/** What the conversation under the open file is doing, or what it said since the file opened. */
export function useStageStatus(conversation: StageConversation | null): StageStatus | null {
  const { state } = useStore();
  const advanced = useAdvancedMode();
  const bot = conversation?.ownerType === "bot" ? state.bots.find((each) => each.id === conversation.ownerId) : undefined;
  const group = conversation?.ownerType === "group" ? state.groups.find((each) => each.id === conversation.ownerId) : undefined;
  const messages = bot ? visibleMessages(bot) : group?.messages ?? NO_MESSAGES;
  const newest = lastPreviewable(messages);
  const opened = useRef(newest?.id);
  const arrived = newest !== undefined && newest.role !== "user" && newest.id !== opened.current && messages.findIndex(({ id }) => id === opened.current) < messages.indexOf(newest);
  if (bot) {
    const waiting = bot.activity === "waiting-on-you";
    if (bot.busy && !waiting) return { kind: "step", bot, last: messages.at(-1) };
    if (!waiting && !bot.waitingForTeammates && !arrived) return null;
    const text = botPreview(bot, messages, state.instances, advanced);
    return text ? { kind: "line", text } : null;
  }
  if (group && (group.busyBotId || group.working || arrived)) return { kind: "line", text: groupPreview(group, state.bots, state.instances, advanced) };
  return null;
}

export function StageStatusRow({ status, face, bottom }: { status: StageStatus; face: ReactNode; bottom: number }) {
  return <div role={status.kind === "line" ? "status" : undefined} data-stage-status data-stage-chrome style={{ bottom: bottom - COMPOSER_CLEARANCE_PX + 6 }}
    className="absolute inset-x-0 z-[1] mx-auto flex h-9 w-max max-w-[min(600px,calc(100%-2rem))] animate-fade-in items-center gap-2 rounded-full bg-composer ps-1 pe-3.5 text-base text-ink-secondary shadow-base ring-[0.5px] ring-line">
    <span aria-hidden="true" className="flex shrink-0">{face}</span>
    {status.kind === "step" ? <SidebarWorkingStep bot={status.bot} last={status.last} /> : <span dir="auto" className="min-w-0 truncate">{status.text}</span>}
  </div>;
}
