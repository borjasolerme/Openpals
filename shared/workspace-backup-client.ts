// Exact app-owned browser state that belongs in an encrypted full backup.
// Never include cookies, authentication tokens, connection caches or unknown keys.
export const WORKSPACE_BACKUP_CLIENT_KEYS = [
  "openpals-drafts",
  "openpals-draft-attachments",
  "openpals-draft-send-ids",
  "openpals-draft-channel-modes",
  "openpals-skin",
  "openpals-show-run-card",
  "openpals-send-key",
  "openpals-color-user-bubbles",
  "openpals-chat-width",
  "openpals.sidebarDensity",
  "openpals.sidebarToolsLayout",
  "openpals.sidebarCollapsedSections.v1",
  "openpals.sidebarSectionOrder.v1",
  "openpals-analytics-opt-out",
  "openpals.remote-voice.v1",
] as const;

export type WorkspaceBackupClientState = Partial<Record<(typeof WORKSPACE_BACKUP_CLIENT_KEYS)[number], string>>;
