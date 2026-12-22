import { Bot as BotIcon, CheckCheck, BellDot, Clock3, Keyboard, MessagesSquare, Palette, Puzzle, Users, type LucideIcon } from "lucide-react";
import type { Dispatch } from "react";
import { applySkinChoice } from "@/lib/skins";
import { t } from "@/lib/i18n";
import { botUnreadThreadIds, markBotRead } from "@/lib/mark-read";
import { rankMatches, type TextMatch } from "@/lib/search-text";
import { localizedTaskTitle } from "@/lib/task-title";
import { newRoomRequest } from "@/lib/window-request";
import type { LocaleKey } from "@/locales";
import { api, openBot } from "@/state/store";
import type { Action, AppState, Bot, Group, Task } from "@/state/store-types";
import { isArchived } from "./SidebarThreadRow";
import type { SettingsPlace } from "./settings-sections";
import { THEMES } from "./ThemeRow";

type Item =
  | { kind: "bot" | "archived"; bot: Bot }
  | { kind: "room"; group: Group }
  | { kind: "thread"; group: Group; task: Task }
  | { kind: "action" | "settings" | "routine"; icon: LucideIcon; detail?: string };

export type PaletteEntry = Item & {
  key: string;
  name: string;
  /** What else finds it. */
  keywords?: string;
  match: TextMatch;
  open: () => void | Promise<void>;
};

type Candidate = PaletteEntry extends infer Entry ? Entry extends PaletteEntry ? Omit<Entry, "match"> : never : never;

const OPEN_THREADS = 5;

function threads(state: AppState, dispatch: Dispatch<Action>): Candidate[] {
  return state.groups
    .filter((group) => !group.dm && (group.tasks?.length ?? 0) > 1)
    .flatMap((group) => (group.tasks ?? []).filter((task) => !isArchived(task)).map((task) => ({ group, task })))
    .sort((a, b) => (b.task.updatedAt ?? b.task.createdAt ?? 0) - (a.task.updatedAt ?? a.task.createdAt ?? 0))
    .map(({ group, task }) => ({
      kind: "thread" as const, group, task, key: `thread:${task.threadId}`, name: localizedTaskTitle(task.title), keywords: group.name,
      open: () => {
        dispatch({ type: "select", id: group.id });
        if (group.threadId !== task.threadId) dispatch({ type: "switchGroupTask", groupId: group.id, threadId: task.threadId });
      },
    }));
}

/** Marks the open chat read or unread, whichever it is not. */
function readAction(state: AppState, dispatch: Dispatch<Action>): Candidate[] {
  if (state.activeView !== "chat") return [];
  const bot = state.bots.find((candidate) => candidate.id === state.selectedId);
  const group = state.groups.find((candidate) => candidate.id === state.selectedId);
  if (!bot && !group) return [];
  const unread = bot ? botUnreadThreadIds(bot).length > 0 : group!.unread;
  return [{
    kind: "action", key: "action:read", icon: unread ? CheckCheck : BellDot, name: t(unread ? "sidebar.bot.simple.markRead" : "sidebar.bot.simple.markUnread"),
    detail: bot?.name ?? group!.name,
    open: async () => {
      if (group) dispatch({ type: "patchGroup", groupId: group.id, patch: { unread: !unread } });
      else if (unread) await markBotRead(bot!, api, (updated) => dispatch({ type: "botPatched", bot: updated }));
      else dispatch({ type: "markUnread", botId: bot!.id });
    },
  }];
}

function actions(state: AppState, dispatch: Dispatch<Action>): Candidate[] {
  const action = (id: string, icon: LucideIcon, label: LocaleKey, open: () => void): Candidate =>
    ({ kind: "action", key: `action:${id}`, icon, name: t(label), open });
  return [
    action("new-bot", BotIcon, "sidebar.newBotSimple", () => dispatch({ type: "newBot" })),
    action("new-room", Users, "sidebar.newChannel.title", newRoomRequest.send),
    ...readAction(state, dispatch),
    action("shortcuts", Keyboard, "shortcuts.title", () => dispatch({ type: "toggleShortcuts", open: true })),
    action("apps", Puzzle, "sidebar.connectApps", () => dispatch({ type: "togglePlugins", open: true })),
    ...THEMES.map(({ choice, label }): Candidate => ({
      kind: "action", key: `action:theme-${choice}`, icon: Palette, name: `${t("settings.theme.title")}: ${t(label)}`, open: () => applySkinChoice(choice),
    })),
  ];
}

/** What ⌘K offers for `words`, best first within each kind; with nothing typed, the chats, a few open threads and the
 * things to do. */
export function paletteEntries({ state, dispatch, words, settings }: {
  state: AppState;
  dispatch: Dispatch<Action>;
  words: readonly string[];
  settings: readonly SettingsPlace[];
}): PaletteEntry[] {
  const found = (candidates: Candidate[]): PaletteEntry[] =>
    rankMatches(candidates, words, (entry) => entry).map(({ item, match }) => ({ ...item, match }) as PaletteEntry);
  const bot = (kind: "bot" | "archived") => (one: Bot): Candidate =>
    ({ kind, bot: one, key: `${kind}:${one.id}`, name: one.name, keywords: one.title, open: () => openBot(dispatch, one) });
  const chats = [
    ...found(state.bots.filter((one) => !one.hidden).map(bot("bot"))),
    ...found(state.groups.map((group) => ({ kind: "room", group, key: `room:${group.id}`, name: group.name, keywords: group.description, open: () => dispatch({ type: "select", id: group.id }) }))),
  ];
  const openThreads = threads(state, dispatch);
  if (!words.length) return [...chats, ...found(openThreads.slice(0, OPEN_THREADS)), ...found(actions(state, dispatch))];
  return [
    ...chats,
    ...found(openThreads),
    ...found(actions(state, dispatch)),
    ...found(settings.map((page) => ({
      kind: "settings", key: `settings:${page.id}`, icon: page.icon, name: `${t("settings.title")} › ${t(page.labelKey)}`, keywords: page.keywords.join(" "),
      open: () => dispatch({ type: "toggleAppSettings", open: true, section: page.section }),
    }))),
    ...found(state.routines.map((routine) => ({
      kind: "routine", key: `routine:${routine.id}`, icon: routine.groupId ? MessagesSquare : Clock3, name: routine.name,
      detail: state.bots.find((one) => one.id === routine.botId)?.name,
      open: () => dispatch({ type: "showRoutines", routineId: routine.id }),
    }))),
    ...found(state.bots.filter((one) => one.hidden).map(bot("archived"))),
  ];
}
