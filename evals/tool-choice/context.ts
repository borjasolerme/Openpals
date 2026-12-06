import { DEFER_TOOLS_ENV, claudeUpFrontBytes } from "../../server/drivers/agents-claude-defer.ts";
import { agentsToolList } from "../../server/drivers/agents-mcp.ts";

const BASE = { OPENPALS_BOT_ID: "bot-context", OPENPALS_COMPUTER_SELECTION: "1" };
/** A bot's direct chat with nothing extra, and with every switch the catalog has. */
export const CONTEXT_PROFILES: Record<string, Record<string, string>> = {
  default: BASE,
  fullest: {
    ...BASE, OPENPALS_SKILL_AUTHORING_ENABLED: "1", OPENPALS_SHARED_COMPUTERS_ENABLED: "1", OPENPALS_VOICE_NOTES: "1", OPENPALS_X_RESEARCH: "1", OPENPALS_RESEARCH: "1",
    OPENPALS_TEAM_PEOPLE: "1", OPENPALS_IMAGE_GENERATION: "1", OPENPALS_APP_HOSTING: "1",
  },
};

/** Bytes of the agents server a Claude turn sends before any search, every tool whole against all but a few deferred. */
export function contextSizes() {
  return Object.entries(CONTEXT_PROFILES).map(([profile, env]) => {
    const whole = agentsToolList(env).listed;
    const deferred = agentsToolList({ ...env, [DEFER_TOOLS_ENV]: "1" }).listed;
    return {
      profile,
      tools: whole.length,
      loaded: deferred.filter((tool) => !("_meta" in tool)).map((tool) => tool.name),
      before: claudeUpFrontBytes(whole),
      after: claudeUpFrontBytes(deferred),
    };
  });
}
