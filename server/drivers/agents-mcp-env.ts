import { TOOL_BRIDGE_ENV } from "./agents-bridge.ts";
import { TOOL_LIMIT_ENV } from "../tool-count-limit.ts";

/** The settings the harness gives the agents MCP server, and the only ones a request may carry over HTTP. */
export const AGENTS_MCP_ENV = ["OPENPALS_BOT_ID", "OPENPALS_THREAD_ID", "OPENPALS_TURN_DEPTH", "OPENPALS_EXTERNAL_RUNTIME",
  "OPENPALS_SKILL_AUTHORING_ENABLED", "OPENPALS_MEMORY_ENABLED", "OPENPALS_VOICE_NOTES",
  "OPENPALS_X_RESEARCH", "OPENPALS_RESEARCH", "OPENPALS_ESCALATIONS", "OPENPALS_COMPUTER_SELECTION", "OPENPALS_ROOM", TOOL_BRIDGE_ENV, TOOL_LIMIT_ENV] as const;
