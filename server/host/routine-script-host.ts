import { mkdirSync } from "node:fs";

import type { McpServerSpec } from "../contracts.ts";
import type { RoutineChecks } from "../routine-check-types.ts";
import type { ScriptReminder } from "../routine-script.ts";
import type { Routine } from "../routines.ts";
import { scriptedChecks } from "./routine-scripts.ts";
import type { RoutineScriptToolsDeps, ScriptRunTurn } from "./routine-script-tools.ts";

export interface RoutineScriptHost {
  port: number;
  begin(threadId: string): string;
  revoke(threadId: string, generation: string): void;
  release(turn: ScriptRunTurn): void;
  /** A connectors capability for the run's turn, as a turn of the bot's own would hold one. */
  mint(capability: ScriptRunTurn & { kind: "connectors"; depth: 0; skillAuthoring: false; createdBots: 0; openedThreads: 0 }, options: { perTurn: true }): string;
  bot(botId: string): { id: string; cwd?: string } | null | undefined;
  workspaceDir(botId: string): string;
  /** The connected apps' toolkits, to tell which app a tool's slug belongs to. */
  toolkits(): Promise<readonly string[]>;
  appsReady(): boolean;
  /** The MCP servers the bot's own turns may use, with their sign-ins attached. */
  servers(botId: string): Promise<Record<string, McpServerSpec>>;
  /** Whether the bot's tool selection leaves it this tool of an added server. */
  allowsServerTool(botId: string, server: string, tool: string): boolean;
  /** Puts a script's reminder in the person's Today list. */
  remind(routine: Routine, reminder: ScriptReminder): void;
}

/** The tools a script run reaches, on this server. */
export function routineScriptTools(host: RoutineScriptHost): RoutineScriptToolsDeps {
  return {
    port: host.port,
    toolkits: () => host.toolkits(),
    appsReady: () => host.appsReady(),
    added: { servers: (botId) => host.servers(botId), allows: (botId, server, tool) => host.allowsServerTool(botId, server, tool) },
    open: (_botId, threadId) => host.begin(threadId),
    close: (turn) => {
      host.revoke(turn.threadId, turn.generation);
      host.release(turn);
    },
    mint: (turn) => host.mint({ botId: turn.botId, threadId: turn.threadId, generation: turn.generation, kind: "connectors", depth: 0, skillAuthoring: false, createdBots: 0, openedThreads: 0 }, { perTurn: true }),
    folder: (botId) => {
      const own = host.bot(botId)?.cwd;
      if (own) return own;
      // A new bot's own folder is made when it first works; a script may be first.
      const dir = host.workspaceDir(botId);
      mkdirSync(dir, { recursive: true });
      return dir;
    },
  };
}

/** The scheduler's checks with routine scripts on this server's tools. */
export function routineScriptChecks(base: RoutineChecks | undefined, host: RoutineScriptHost): RoutineChecks {
  return scriptedChecks(base, routineScriptTools(host), (routine, reminder) => host.remind(routine, reminder));
}
