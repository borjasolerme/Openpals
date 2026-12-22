import { pinnedInOrder } from "../../shared/pins";
import { botShowsUnread } from "@/lib/bot-unread";
import { matchText, searchWords } from "@/lib/search-text";
import { activeBotsFirst, partitionSidebarGroups } from "@/lib/sidebar-layout";
import { visibleMessages } from "@/state/store";
import type { AppState, Bot, Group } from "@/state/store-types";
import { sidebarBotStatus } from "./SidebarBotActivity";
import { botPreview } from "./sidebar-preview";

type Items = Pick<AppState, "bots" | "groups" | "instances" | "pendingQueued" | "selectedId">;

/** What the list shows, in order: everything pinned, then the bots and rooms that are not. */
export function sidebarItems(state: Items, { query, unreadOnly, advanced }: { query: string; unreadOnly: boolean; advanced: boolean }) {
  const words = searchWords(query);
  const filtered = unreadOnly && words.length === 0;
  const kept = (id: string, unread: boolean) => !filtered || unread || id === state.selectedId;
  const bots = state.bots.filter((bot) => !bot.hidden && kept(bot.id, botShowsUnread(bot))
    && (!words.length || matchText(words, bot.name, `${bot.title} ${botPreview(bot, visibleMessages(bot), state.instances, advanced)}`)));
  const groups = state.groups.filter((group) => kept(group.id, group.unread)
    && matchText(words, group.name, group.tasks?.map((task) => task.title).join(" ")));
  const listed = bots.filter((bot) => !bot.pinned);
  return {
    pins: pinnedInOrder<Bot | Group>([...bots, ...groups]),
    /** The list's bots in the order that is saved, which a move changes. */
    saved: listed,
    bots: activeBotsFirst(listed, (bot) => {
      const { waiting, working } = sidebarBotStatus(bot, state.pendingQueued);
      return waiting || working;
    }),
    ...partitionSidebarGroups(groups.filter((group) => !group.pinned)),
    filtered,
    empty: bots.length === 0 && groups.length === 0,
  };
}
