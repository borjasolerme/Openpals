import type { LocaleKey } from "@/locales";
import { t } from "./i18n";
import type { SendKey } from "./send-key";

export interface ShortcutItem {
  id: string;
  labelKey: LocaleKey;
  macKeys: string[];
  winKeys: string[];
}

export interface ShortcutGroup {
  labelKey: LocaleKey;
  items: ShortcutItem[];
}

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    labelKey: "shortcuts.group.navigation",
    items: [
      {
        id: "command-palette",
        labelKey: "shortcuts.commandPalette",
        macKeys: ["⌘", "K"],
        winKeys: ["Ctrl", "K"],
      },
      {
        id: "new-bot",
        labelKey: "shortcuts.newBot",
        macKeys: ["⌘", "N"],
        winKeys: ["Ctrl", "N"],
      },
      {
        id: "new-room",
        labelKey: "shortcuts.newRoom",
        macKeys: ["⌘", "⇧", "N"],
        winKeys: ["Ctrl", "Shift", "N"],
      },
      {
        id: "cycle-chats",
        labelKey: "shortcuts.cycleChats",
        macKeys: ["⌃", "Tab"],
        winKeys: ["Ctrl", "Tab"],
      },
      {
        id: "chat-history",
        labelKey: "shortcuts.backForward",
        macKeys: ["⌘", "[ / ]"],
        winKeys: ["Ctrl", "[ / ]"],
      },
      {
        id: "jump-bot",
        labelKey: "shortcuts.jumpBot",
        macKeys: ["⌘", "1–9"],
        winKeys: ["Ctrl", "1–9"],
      },
      {
        id: "toggle-sidebar",
        labelKey: "shortcuts.toggleSidebar",
        macKeys: ["⌘", "\\"],
        winKeys: ["Ctrl", "\\"],
      },
      {
        id: "hide-sidebar",
        labelKey: "shortcuts.hideSidebar",
        macKeys: ["⌘", "B"],
        winKeys: ["Ctrl", "B"],
      },
      {
        id: "switch-bot",
        labelKey: "shortcuts.switchBot",
        macKeys: ["⌘", "⇧", "[ / ]"],
        winKeys: ["Ctrl", "Shift", "[ / ]"],
      },
      {
        id: "find-conversation",
        labelKey: "shortcuts.findConversation",
        macKeys: ["⌘", "F"],
        winKeys: ["Ctrl", "F"],
      },
    ],
  },
  {
    labelKey: "shortcuts.group.chat",
    items: [
      {
        id: "send-message",
        labelKey: "shortcuts.sendMessage",
        macKeys: ["Return"],
        winKeys: ["Enter"],
      },
      {
        id: "new-line",
        labelKey: "shortcuts.newLine",
        macKeys: ["⇧", "Return"],
        winKeys: ["Shift", "Enter"],
      },
      {
        id: "send-follow-up",
        labelKey: "shortcuts.sendFollowUp",
        macKeys: ["⌘", "Return"],
        winKeys: ["Ctrl", "Enter"],
      },
      {
        id: "dictate",
        labelKey: "shortcuts.dictate",
        macKeys: ["⌘", "D"],
        winKeys: ["Ctrl", "D"],
      },
      {
        id: "move-attachment",
        labelKey: "shortcuts.moveAttachment",
        macKeys: ["⌥", "← / →"],
        winKeys: ["Alt", "← / →"],
      },
      {
        id: "edit-last-message",
        labelKey: "shortcuts.editLastMessage",
        macKeys: ["↑"],
        winKeys: ["↑"],
      },
      {
        id: "close-panel",
        labelKey: "shortcuts.closePanel",
        macKeys: ["Esc"],
        winKeys: ["Esc"],
      },
      {
        id: "shortcuts-cheat-sheet",
        labelKey: "shortcuts.showShortcuts",
        macKeys: ["⌘", "/"],
        winKeys: ["Ctrl", "/"],
      },
    ],
  },
  {
    labelKey: "shortcuts.group.calls",
    items: [
      {
        id: "live-call-mute",
        labelKey: "shortcuts.callMute",
        macKeys: ["⌘", "⇧", "M"],
        winKeys: ["Ctrl", "Shift", "M"],
      },
      {
        id: "live-call-hang-up",
        labelKey: "shortcuts.callHangUp",
        macKeys: ["⌘", "⇧", "H"],
        winKeys: ["Ctrl", "Shift", "H"],
      },
    ],
  },
  {
    labelKey: "shortcuts.group.manage",
    items: [
      {
        id: "save-bulletin",
        labelKey: "shortcuts.saveInstructions",
        macKeys: ["⌘", "Return"],
        winKeys: ["Ctrl", "Enter"],
      },
      {
        id: "reorder-section",
        labelKey: "shortcuts.reorderSection",
        macKeys: ["⌥", "↑ / ↓"],
        winKeys: ["Alt", "↑ / ↓"],
      },
    ],
  },
];

type Keys = Pick<ShortcutItem, "macKeys" | "winKeys">;
const ENTER: Keys = { macKeys: ["Return"], winKeys: ["Enter"] };
const SHIFT_ENTER: Keys = { macKeys: ["⇧", "Return"], winKeys: ["Shift", "Enter"] };
const MOD_ENTER: Keys = { macKeys: ["⌘", "Return"], winKeys: ["Ctrl", "Enter"] };
const SEND_ROWS: Record<Exclude<SendKey, "enter">, [Keys, Keys, Keys]> = {
  "shift-enter": [SHIFT_ENTER, ENTER, MOD_ENTER],
  "mod-enter": [MOD_ENTER, ENTER, { macKeys: ["⌘", "⇧", "Return"], winKeys: ["Ctrl", "Shift", "Enter"] }],
};

export function shortcutGroupsFor(sendKey: SendKey): readonly ShortcutGroup[] {
  if (sendKey === "enter") return SHORTCUT_GROUPS;
  const [send, newLine, followUp] = SEND_ROWS[sendKey];
  return SHORTCUT_GROUPS.map((group) => ({
    ...group,
    items: group.items.map((item) =>
      item.id === "send-message" ? { ...item, ...send }
        : item.id === "new-line" ? { ...item, ...newLine }
          : item.id === "send-follow-up" ? { ...item, ...followUp }
            : item),
  }));
}

export function isSidebarToggle(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "defaultPrevented">): boolean {
  return !event.defaultPrevented && event.key === "\\" && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
}

export function isSidebarHideToggle(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "defaultPrevented">): boolean {
  return !event.defaultPrevented && event.key.toLowerCase() === "b" && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
}

/**
 * The step of ⌘⇧] / ⌘⇧[ (Ctrl+Shift outside macOS) through the bots: 1, -1, or null for any other key. Outside
 * macOS, Shift turns the key into "}" / "{", so those count too. The physical key (`code`) is not used: on many
 * layouts BracketRight types another character.
 */
export function botCycleStep(event: Pick<KeyboardEvent, "key">): 1 | -1 | null {
  if (event.key === "]" || event.key === "}") return 1;
  if (event.key === "[" || event.key === "{") return -1;
  return null;
}

export function shouldOpenKeyboardShortcuts(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.altKey) return false;
  const helpKey = event.key === "?" && !event.metaKey && !event.ctrlKey;
  const helpChord = event.key === "/" && (event.metaKey || event.ctrlKey) && !event.shiftKey;
  if (!helpKey && !helpChord) return false;
  const target = event.target;
  return !(target instanceof HTMLElement && (
    target.isContentEditable || target.closest("input, textarea, select, dialog, [role=dialog]")
  ));
}

export function isMacPlatform(): boolean {
  if (typeof window !== "undefined" && window.ogb?.platform) {
    return window.ogb.platform === "darwin";
  }
  if (typeof navigator !== "undefined" && navigator.userAgent) {
    return navigator.userAgent.includes("Mac");
  }
  return true;
}

export function shortcutKeysForPlatform(
  item: ShortcutItem,
  isMac: boolean = isMacPlatform(),
): string[] {
  return isMac ? item.macKeys : item.winKeys;
}

/** A shortcut's keys on this computer, or nothing for an id that is not in the list. */
export function shortcutKeys(id: string): string[] | undefined {
  const item = SHORTCUT_GROUPS.flatMap((group) => group.items).find((entry) => entry.id === id);
  return item && shortcutKeysForPlatform(item);
}

export function filterShortcutGroups(
  groups: readonly ShortcutGroup[],
  query: string,
  isMac: boolean = isMacPlatform(),
): ShortcutGroup[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...groups];

  return groups
    .map((group) => {
      const filteredItems = group.items.filter((item) => {
        const keys = shortcutKeysForPlatform(item, isMac).join(" ").toLowerCase();
        return (
          t(item.labelKey).toLowerCase().includes(normalized) ||
          t(group.labelKey).toLowerCase().includes(normalized) ||
          keys.includes(normalized)
        );
      });
      return { ...group, items: filteredItems };
    })
    .filter((group) => group.items.length > 0);
}
