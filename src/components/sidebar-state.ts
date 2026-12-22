import type { AppState } from "@/state/store-types";

/** What the sidebar list draws: a change anywhere else in the store leaves it alone. */
export const sidebarState = (s: AppState) => ({
  bots: s.bots, groups: s.groups, pendingQueued: s.pendingQueued, instances: s.instances, config: s.config, selectedId: s.selectedId,
  activeView: s.activeView, sidePanel: s.sidePanel, deletingBots: s.deletingBots, revealThread: s.revealThread,
  liveCall: s.liveCall, botCreationPending: s.botCreationPending, mascotMotion: s.activeView === "chat" && s.mascotMotion?.botId === s.selectedId ? s.mascotMotion : null,
});
