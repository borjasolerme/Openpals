// The tools a routine's script reaches, outside any conversation's turn. Security invariant: every call goes through the
// door the bot's own call goes through: an app call meets the connectors gate (grants, scopes, team rules) with a
// connectors capability, a command runs as the bot in its box, and a server the person added is only read
// (routine-script-servers.ts). The capability belongs to a turn of the script run's
// own, on a thread no conversation has, opened at its first app call and revoked when the run ends.
import { resolve as resolvePath } from "node:path";

import { toolData } from "../connected-reads.ts";
import { parseMcpResponse } from "../connector-tools-list.ts";
import { killCliTree, spawnCli } from "../procs.ts";
import { appFrame } from "../routine-script-app.ts";
import { NO_BROWSER, SHELL_TIMEOUT_MS, type ScriptTools } from "../routine-script.ts";
import type { Routine } from "../routines.ts";
import { publicFetch } from "./routine-script-fetch.ts";
import { createScriptServers, type ScriptServersDeps } from "./routine-script-servers.ts";
import { scriptThreadId } from "../routine-script-thread.ts";

const OUTPUT_BYTES = 256 * 1024;
const NO_VM = "A routine script runs commands in the bot's box only. Return { send: { prompt } } to have the bot do it.";

/** The turn one script run works in. */
export interface ScriptRunTurn { botId: string; threadId: string; generation: string }

export interface RoutineScriptToolsDeps {
  port: number;
  /** Begins the capabilities of a script run's own turn on `threadId`, which no conversation has; its generation. */
  open(botId: string, threadId: string): string;
  /** Ends them. */
  close(turn: ScriptRunTurn): void;
  /** A connectors bearer for that turn. */
  mint(turn: ScriptRunTurn): string;
  /** Where the bot's commands start. */
  folder(botId: string): string;
  /** The connected apps' toolkits, to tell which app a tool belongs to (routine-script-runner.ts). */
  toolkits?(): Promise<readonly string[]>;
  /** Whether the server's own connected apps are set up. Without them, an app is read through a Composio server the person
   * added. */
  appsReady?(): boolean;
  /** The MCP servers the person added. */
  added?: Pick<ScriptServersDeps, "servers" | "allows" | "open">;
  /** For tests: in place of the public-only fetch (routine-script-fetch.ts). */
  fetch?: ScriptTools["fetch"];
}

export { scriptThreadId } from "../routine-script-thread.ts";

const rpcId = () => Math.floor(Math.random() * 1e9);
const record = (value: unknown): Record<string, unknown> | undefined => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined);

async function postConnectors(port: number, token: string, frame: Record<string, unknown>, signal: AbortSignal): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/internal/connectors/mcp`, {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(frame), signal,
    });
    // The connectors gate passes the connected-apps service's own framing on, which may be an event stream.
    const parsed = (res.headers.get("content-type")?.includes("text/event-stream")
      ? parseMcpResponse(await res.text(), frame.id) ?? {}
      : await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok && !parsed.error, body: parsed };
  } catch (error) {
    return { ok: false, body: { error: error instanceof Error ? error.message : String(error) } };
  }
}

/** The answer of an app call: its data, or the plain text of a tool that answers in words. */
function appAnswer(slug: string, body: Record<string, unknown>): unknown {
  try {
    return toolData(slug, body);
  } catch (error) {
    const result = record(body.result);
    const parts = (Array.isArray(result?.content) ? result.content : []).map(record).map((part) => part?.text).filter((text): text is string => typeof text === "string");
    const first = parts[0];
    if (first !== undefined && result?.isError !== true) {
      try { JSON.parse(first); } catch { return parts.join("\n"); }
    }
    throw error;
  }
}

/** `value`, unless a script is not given that much at once. */
function within(value: unknown): unknown {
  if (Buffer.byteLength(JSON.stringify(value) ?? "") > OUTPUT_BYTES) throw new Error(`the output went over ${OUTPUT_BYTES / 1024} KB`);
  return value;
}

/** The server's PATH with the system's own folders after it: a server started with a short PATH still finds sleep or cp. */
function commandPath(): string {
  const own = process.env.PATH ?? "";
  if (process.platform === "win32") return own;
  const parts = own.split(":").filter(Boolean);
  for (const dir of ["/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]) if (!parts.includes(dir)) parts.push(dir);
  return parts.join(":");
}

/** Runs `command` as the bot, in its box where the box is on, and collects up to OUTPUT_BYTES of its output. */
function runInBox(botId: string, folder: string, command: string, cwd: string | undefined, signal: AbortSignal): Promise<{ ok: boolean; output: string }> {
  const shell = process.platform === "win32"
    ? { command: process.env.ComSpec || "cmd.exe", args: ["/d", "/s", "/c", command] }
    : { command: "/bin/sh", args: ["-c", command] };
  return new Promise((done) => {
    let child: ReturnType<typeof spawnCli>;
    try {
      child = spawnCli(shell.command, shell.args, {
        cwd: cwd ? resolvePath(folder, cwd) : folder,
        env: { PATH: commandPath(), HOME: process.env.HOME, LANG: process.env.LANG },
        stdio: ["pipe", "pipe", "pipe"],
        box: { botId },
      }, "bot");
    } catch (error) {
      done({ ok: false, output: error instanceof Error ? error.message : String(error) });
      return;
    }
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let over = false;
    const take = (into: Buffer[]) => (chunk: Buffer) => {
      size += chunk.length;
      if (size > OUTPUT_BYTES) {
        if (!over) { over = true; void killCliTree(child, 0); }
        return;
      }
      into.push(chunk);
    };
    child.stdout.on("data", take(out));
    child.stderr.on("data", take(err));
    const stop = () => { void killCliTree(child, 0); };
    signal.addEventListener("abort", stop, { once: true });
    child.on("error", (error) => done({ ok: false, output: error.message }));
    child.on("close", (code) => {
      signal.removeEventListener("abort", stop);
      if (over) return done({ ok: false, output: `the output went over ${OUTPUT_BYTES / 1024} KB` });
      const stdout = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      done(code === 0 ? { ok: true, output: stdout } : { ok: false, output: (stderr.trim() || stdout.trim() || `exit code ${code}`).slice(-2_000) });
    });
  });
}

export function createRoutineScriptTools(deps: RoutineScriptToolsDeps): (routine: Routine) => ScriptTools {
  return (routine) => {
    let turn: ScriptRunTurn | null = null;
    const opened = (): ScriptRunTurn => {
      if (!turn) {
        const threadId = scriptThreadId(routine.id);
        turn = { botId: routine.botId, threadId, generation: deps.open(routine.botId, threadId) };
      }
      return turn;
    };

    const added = createScriptServers({ servers: async () => ({}), allows: () => false, ...deps.added, folder: deps.folder }, routine.botId);
    const appsFromAdded = async () => deps.appsReady?.() === false && await added.hasApps();

    return {
      async app({ app, tool, args, account, signal }) {
        if (await appsFromAdded()) {
          const result = await added.appCall({ app, tool, args, ...(account ? { account } : {}), signal });
          return within(appAnswer(tool, { result }));
        }
        let call: ReturnType<typeof appFrame>;
        try {
          call = appFrame(tool, args, account, rpcId());
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : String(error));
        }
        const answer = await postConnectors(deps.port, deps.mint(opened()), call.frame, signal);
        if (!answer.ok) throw new Error(String(record(answer.body.error)?.message ?? answer.body.error ?? "the app call was refused"));
        return within(appAnswer(call.slug, answer.body));
      },
      mcp: async ({ server, tool, args, signal }) => within(await added.call({ server, tool, args, signal })),
      async shell({ command, cwd, where, signal }) {
        if (where === "vm") throw new Error(NO_VM);
        return runInBox(routine.botId, deps.folder(routine.botId), command, cwd, AbortSignal.any([signal, AbortSignal.timeout(SHELL_TIMEOUT_MS)]));
      },
      browser: async () => { throw new Error(NO_BROWSER); },
      fetch: (input) => (deps.fetch ?? publicFetch)(input),
      ...(deps.toolkits ? { toolkits: async () => (await appsFromAdded() ? [] : deps.toolkits!()) } : {}),
      close() {
        added.close();
        if (turn) deps.close(turn);
        turn = null;
      },
    };
  };
}
