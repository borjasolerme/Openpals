import type { AppState, Action, SidePanelKind } from "../store-types";
import { withMascotMotion, withoutPanel } from "./state-edits";

type PanelAction = Extract<Action, {
  type:
    | "showRoutines" | "showChat" | "showWebPanel" | "error" | "toggleSettings" | "togglePlugins"
    | "revealThread" | "focusMessage" | "focusMessageConsumed" | "unreadDividerDone"
    | "dataResultFocusConsumed" | "signInFocusConsumed" | "toggleComputer" | "toggleInspector"
    | "toggleActivity" | "toggleNotifications" | "toggleNotificationsPinned" | "toggleAppSettings"
    | "closeSidePanel" | "toggleShortcuts" | "toggleTour" | "toggleWelcome" | "dataView"
}>;

function toggleSidePanel(state: AppState, kind: SidePanelKind, open = state.sidePanel !== kind): AppState {
  return open ? { ...state, sidePanel: kind, appSettingsOpen: false } : withoutPanel(state, kind);
}

export function reducePanels(state: AppState, action: PanelAction): AppState {
  switch (action.type) {
    case "showRoutines":
      return {
        ...state,
        activeView: "routines",
        routinesFocus: { section: action.section, view: action.view, botId: action.botId, routineId: action.routineId, runStatus: action.runStatus, nonce: state.routinesFocus.nonce + 1 },
        sidePanel: null,
        appSettingsOpen: false,
        pluginsOpen: false,
      };
    case "showChat":
      return state.activeView === "chat" ? state : { ...state, activeView: "chat" };
    case "showWebPanel":
      return {
        ...state,
        activeView: "web-panel",
        webPanelId: action.id,
        sidePanel: state.sidePanel === "notifications" ? "notifications" : null, appSettingsOpen: false, pluginsOpen: false,
      };
    case "error":
      return {
        ...(action.message && state.selectedId
          ? withMascotMotion(state, state.selectedId, "alert")
          : state),
        error: action.message,
      };
    case "toggleSettings": {
      if (action.botId !== undefined && !state.bots.some((bot) => bot.id === action.botId && !bot.hidden)) return state;
      const selectedId = action.botId ?? state.selectedId;
      const shown = state.sidePanel === "settings";
      const open = action.open ?? (action.botId !== undefined || !shown);
      const freshOpen = open && !shown;
      const named = action.section !== undefined;
      return {
        ...toggleSidePanel(state, "settings", open),
        selectedId,
        botSettingsSection: action.section ?? state.botSettingsSection,
        botSettingsExpandAccordion: open ? named || (freshOpen && state.botSettingsSectionStored) : false,
        botSettingsExpandRemembered: open ? !named && freshOpen && state.botSettingsSectionStored : false,
        botSettingsSectionStored: named || state.botSettingsSectionStored,
      };
    }
    case "togglePlugins": {
      const open = action.open ?? !state.pluginsOpen;
      return {
        ...(open ? { ...withoutPanel(state, "settings"), appSettingsOpen: false, shortcutsOpen: false } : state),
        pluginsOpen: open,
        pluginsSurface: action.surface ?? state.pluginsSurface,
      };
    }
    case "revealThread":
      return { ...state, revealThread: { threadId: action.threadId, nonce: (state.revealThread?.nonce ?? 0) + 1 } };
    case "focusMessage":
      return {
        ...state,
        focusMessage: {
          threadId: action.threadId,
          messageId: action.messageId,
          matchText: action.matchText,
          nonce: (state.focusMessage?.nonce ?? 0) + 1,
          consumed: false,
        },
      };
    case "focusMessageConsumed":
      if (!state.focusMessage || state.focusMessage.nonce !== action.nonce) return state;
      return { ...state, focusMessage: { ...state.focusMessage, consumed: true } };
    case "unreadDividerDone":
      return state.unreadDivider?.threadId === action.threadId ? { ...state, unreadDivider: null } : state;
    case "dataResultFocusConsumed":
      return state.dataResultFocus?.requestId === action.requestId
        ? { ...state, dataResultFocus: { ...state.dataResultFocus, consumed: true } } : state;
    case "signInFocusConsumed":
      return state.signInFocus?.requestId === action.requestId
        ? { ...state, signInFocus: { ...state.signInFocus, consumed: true } } : state;
    case "toggleComputer":
      return {
        ...toggleSidePanel(state, "computer", action.open),
        selectedId: action.botId !== undefined && state.bots.some((bot) => bot.id === action.botId) ? action.botId : state.selectedId,
      };
    case "toggleInspector":
      return toggleSidePanel(state, "inspector", action.open);
    case "toggleActivity":
      return toggleSidePanel(state, "activity", action.open);
    case "toggleNotifications":
      return toggleSidePanel(state, "notifications", action.open);
    case "closeSidePanel":
      return state.sidePanel === "settings" ? reducePanels(state, { type: "toggleSettings", open: false }) : { ...state, sidePanel: null };
    case "toggleNotificationsPinned":
      return { ...state, notificationsPinned: action.pinned ?? !state.notificationsPinned };
    case "toggleAppSettings": {
      const open = action.open ?? !state.appSettingsOpen;
      return {
        ...(open ? { ...state, sidePanel: state.sidePanel === "notifications" && state.notificationsPinned ? "notifications" : null, pluginsOpen: false } : state),
        appSettingsOpen: open,
        appSettingsSection: action.section ?? state.appSettingsSection,
        appSettingsPhonePairing: action.phonePairing && open ? state.appSettingsPhonePairing + 1 : 0,
      };
    }
    case "toggleShortcuts": {
      const open = action.open ?? !state.shortcutsOpen;
      return {
        ...state,
        shortcutsOpen: open,
      };
    }
    case "toggleTour": {
      const open = action.open ?? !state.tourOpen;
      return { ...state, tourOpen: open, appSettingsOpen: open ? false : state.appSettingsOpen };
    }
    case "toggleWelcome": {
      const open = action.open ?? !state.welcomeOpen;
      return {
        ...state,
        welcomeOpen: open,
        appSettingsOpen: open ? false : state.appSettingsOpen,
        shortcutsOpen: open ? false : state.shortcutsOpen,
      };
    }
    case "dataView":
      return { ...state, dataView: action.view };
  }
}
