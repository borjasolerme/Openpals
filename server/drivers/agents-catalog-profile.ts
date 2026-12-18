// The OPENPALS_* switches the harness gives the agents proxy, read into the profile agents-catalog.ts lists tools for.

/** Which tools a conversation is shown, the same on every one of its turns. Presentation only: the server still
 * authenticates and scopes every call. */
export interface CatalogProfile {
  skillAuthoring: boolean;
  voiceNotes: boolean;
  /** A treg key is held and this bot's research switch is on: x_search is mounted. Absent means off. */
  xResearch?: boolean;
  /** As xResearch, and research works for that key: research_search, research_endpoint and research_call are mounted
   * too. Absent means off. */
  research?: boolean;
  memoryEnabled?: boolean;
  /** Only for Watcher's own tool. Never written into a schema: a list that names its bot can't share a prompt cache with other bots. */
  botId: string;
  /** features.chiefEscalations: raise_escalation is mounted. */
  escalations?: boolean;
  /** A direct chat whose bot may pick where it works (Works on is not Off): select_computer
   * is mounted, and the harness refuses a pick on any turn but a person's own message. */
  computerSelection?: boolean;
  /** A room's thread: the widget and page tools, which rooms refuse, and the wait tools, since a room holds no wait,
   * are not mounted. */
  room?: boolean;
  /** A routine run's own conversation: report_run is mounted. */
  routineRun?: boolean;
}

/** Everything is off unless the harness says "1". */
export function catalogProfileFromEnv(env: NodeJS.ProcessEnv): CatalogProfile {
  return {
    skillAuthoring: env.OPENPALS_SKILL_AUTHORING_ENABLED === "1",
    voiceNotes: env.OPENPALS_VOICE_NOTES === "1",
    xResearch: env.OPENPALS_X_RESEARCH === "1",
    research: env.OPENPALS_RESEARCH === "1",
    memoryEnabled: env.OPENPALS_MEMORY_ENABLED !== "0",
    botId: env.OPENPALS_BOT_ID ?? "",
    escalations: env.OPENPALS_ESCALATIONS === "1",
    computerSelection: env.OPENPALS_COMPUTER_SELECTION === "1",
    room: env.OPENPALS_ROOM === "1",
    routineRun: env.OPENPALS_ROUTINE_RUN === "1",
  };
}
