#!/usr/bin/env -S node --experimental-strip-types
// The openpals headless verbs for verifying an isolated fixture. A verb that
// changes something never runs on a server it merely found.
import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";

import { EXIT, HeadlessError } from "../server/headless/args.ts";
import { runHeadlessCommand } from "../server/headless/main.ts";
import type { handleToolCall, request } from "./mcp-server.ts";
import { launchUi, runControlOpenpalsUi } from "./testing/control-openpals-ui.ts";
import { removeTempDir, waitForExit } from "../server/testing/cleanup.ts";
import { hostTimeout } from "../server/testing/host-timeout.ts";
import { freePortBlock } from "../server/testing/ports.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Outside the bot name pool, so no suite can plan a bot that collides with the
 * starter. */
export const FIXTURE_STARTER_BOT_NAME = "Fixture Starter";
const FAKE_CLI = join(ROOT, "server", "testing", "fake-claude-cli.ts");

export class ControlOpenpalsError extends HeadlessError {
  constructor(message: string, hint?: string) {
    super(message, EXIT.failed, hint);
  }
}

export interface ControlOpenpalsDependencies {
  callTool?: typeof handleToolCall;
  request?: typeof request;
  env?: NodeJS.ProcessEnv;
}

export const HELP_UI = `renderer (needs a ui launch handle; every verb takes --ui HANDLE, never discovery):
  node --experimental-strip-types scripts/control-openpals.ts ui launch [--entry threads] [--tool-calls JSON] [--mode happy] [--engine codex|acp|cline|copilot|opencode] [--first-run]
  ui snapshot --ui HANDLE [--interactive]
  ui click --ui HANDLE (--ref @eN | --name NAME)
  ui type --ui HANDLE (--ref @eN | --name NAME) --text TEXT
  ui press --ui HANDLE --keys KEYS
  ui screenshot --ui HANDLE --out PATH.png
  ui console --ui HANDLE
  ui eval --ui HANDLE --js CODE
  ui flag --ui HANDLE --set features.NAME=VALUE [--dry-run]
  ui wait-settle --ui HANDLE [--timeout 30]
  ui help`;

export const HELP = `control-openpals — the openpals headless verbs (docs/headless-cli.md), for verifying a fixture

read-only (every verb also takes --url URL):
  doctor
  bots
  channels
  models
  messages --bot ID [--task ID] [--limit 30]
  messages --channel ID [--task ID] [--limit 30]
  wait --bot ID [--task ID] [--timeout 30] [--for job|turn]
  wait --channel ID [--task ID] [--timeout 30]
  export --thread ID --out DIR
  events --job THREAD_ID --until-settled

mutating (an explicit --url or OPENPALS_URL/OPENPALS_PORT is required):
  new-bot --name NAME
  new-channel --name NAME --members ID,ID
  send --bot ID --text TEXT [--task ID] [--dry-run]
  send-channel --channel ID --text TEXT [--task ID] [--dry-run]
  run --bot ID --text TEXT [--wait job|turn|none] [--timeout 5m] [--export DIR]
  interrupt --bot ID [--task ID] [--tree] [--dry-run]
  interrupt --channel ID [--task ID] [--dry-run]
  edit --bot ID --message ID --text TEXT [--task ID] [--dry-run]
  set-model --bot ID --instance ID --model ID [--task ID] [--effort LEVEL] [--dry-run]
  team apply FILE [--dry-run | --check]

${HELP_UI}

isolated fixture:
  node --experimental-strip-types scripts/control-openpals.ts launch

Output is JSON. wait defaults to 30 seconds here. launch and ui launch own a temporary fake-engine server until interrupted.`;

const commonOptions = {
  url: { type: "string" },
} satisfies ParseArgsOptionsConfig;

export function parse(
  command: string,
  args: string[],
  options: ParseArgsOptionsConfig = {},
): Record<string, unknown> & { url?: string } {
  try {
    return parseArgs({
      args,
      options: { ...commonOptions, ...options },
      strict: true,
      allowPositionals: false,
    }).values as Record<string, unknown> & { url?: string };
  } catch (error) {
    throw new ControlOpenpalsError(
      error instanceof Error ? error.message : String(error),
      `run control-openpals help for the ${command} syntax`,
    );
  }
}

export async function runControlOpenpals(
  argv: string[],
  dependencies: ControlOpenpalsDependencies = {},
): Promise<unknown> {
  const [command = "help", ...args] = argv;
  if (command === "help" || command === "--help" || command === "-h") return HELP;
  if (command === "launch") throw new ControlOpenpalsError("launch is available only from the executable CLI");
  if (command === "ui") return runControlOpenpalsUi(args);
  return runHeadlessCommand(argv, {
    env: dependencies.env ?? process.env,
    ...(dependencies.callTool ? { callTool: dependencies.callTool } : {}),
    ...(dependencies.request ? { request: dependencies.request } : {}),
    requireExplicitForMutations: true,
    defaultWaitMs: 30_000,
  });
}

export interface VerificationServer {
  info: { url: string; pid: number; dataDir: string; logPath: string };
  fixtureDumpPath: string;
  child: ChildProcess;
  close(): Promise<void>;
}

/** A temporary home in `dataDir`, the fake engine's knobs from `parentEnv`, node
 * on PATH, and nothing else from the parent shell or this machine's CLIs. */
export function verificationServerEnvironment(parentEnv: NodeJS.ProcessEnv, dataDir: string, port: number): NodeJS.ProcessEnv {
  const childEnv: NodeJS.ProcessEnv = {};
  const platformKeys = new Set(["SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "LANG", "LC_ALL", "TZ"]);
  for (const [key, value] of Object.entries(parentEnv)) {
    const normalized = key.toUpperCase();
    if (value && platformKeys.has(normalized)) childEnv[normalized] = value;
  }
  const fixtureTemp = join(dataDir, "tmp");
  Object.assign(childEnv, {
    HOME: dataDir,
    USERPROFILE: dataDir,
    APPDATA: join(dataDir, "AppData", "Roaming"),
    LOCALAPPDATA: join(dataDir, "AppData", "Local"),
    XDG_CONFIG_HOME: join(dataDir, ".config"),
    XDG_CACHE_HOME: join(dataDir, ".cache"),
    XDG_DATA_HOME: join(dataDir, ".local", "share"),
    TEMP: fixtureTemp,
    TMP: fixtureTemp,
    TMPDIR: fixtureTemp,
    HERMES_HOME: join(dataDir, ".hermes"),
    OPENPALS_DATA_DIR: dataDir,
    OPENPALS_PORT: String(port),
    OPENPALS_WEBHOOK_PORT: String(port + 1),
    // A caller's FAKE_CLAUDE_MODE overrides this below to drive failure paths.
    FAKE_CLAUDE_MODE: parentEnv.FAKE_CLAUDE_MODE || "happy",
    FAKE_CLAUDE_DUMP: join(dataDir, "fake-claude-dump.json"),
    // POSIX resolves the fake CLI's `#!/usr/bin/env node` shebang through PATH;
    // Windows resolves it through spawnCli without a shell.
    PATH: dirname(process.execPath),
    // Without it the server also scans /opt/homebrew/bin, /usr/local/bin and the
    // login shell's PATH, finding a developer's own engine CLIs that CI lacks.
    OPENPALS_TEST_SEALED_PATH: "1",
  });
  // The fake engines' knobs are the one thing a caller may script into the child.
  for (const [key, value] of Object.entries(parentEnv)) {
    // FAKE_CLAUDE_DUMP stays the launcher's: assertions read fixtureDumpPath.
    if ((key.startsWith("FAKE_CLAUDE_") || key.startsWith("FAKE_CODEX_TEXT_") || key.startsWith("FAKE_CODEX_COMMAND") || key.startsWith("FAKE_STREAM_") || key === "FAKE_ACP_HANG_ON") && key !== "FAKE_CLAUDE_DUMP" && value) childEnv[key] = value;
  }
  // One log line per browser call and preview frame.
  if (parentEnv.OPENPALS_BROWSER_TIMING === "1") childEnv.OPENPALS_BROWSER_TIMING = "1";
  // Warm summaries' minutes as seconds (server/warm-summary.ts), and the switch that turns them off.
  for (const key of ["OPENPALS_WARM_SUMMARY_TIME_SCALE", "OPENPALS_WARM_SUMMARY"]) if (parentEnv[key]) childEnv[key] = parentEnv[key];
  // A loopback fake only: the key never reaches a real provider.
  const liveUrl = parentEnv.OPENPALS_OPENAI_LIVE_URL?.trim() ?? "";
  if (/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(liveUrl)) {
    childEnv.OPENPALS_OPENAI_LIVE_URL = liveUrl;
    if (parentEnv.OPENPALS_OPENAI_LIVE_KEY) childEnv.OPENPALS_OPENAI_LIVE_KEY = parentEnv.OPENPALS_OPENAI_LIVE_KEY;
  }
  // A loopback stand-in for Postiz Cloud only (server/testing/fake-postiz.ts): no test signs in to the real one.
  const postizUrl = parentEnv.OPENPALS_POSTIZ_CLOUD_URL?.trim() ?? "";
  if (/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(postizUrl)) childEnv.OPENPALS_POSTIZ_CLOUD_URL = postizUrl;
  // A loopback Composio project only (server/testing/fake-connected-apps.ts): its key never reaches the real one.
  const composioApis = [parentEnv.OPENPALS_COMPOSIO_API?.trim() ?? "", parentEnv.OPENPALS_COMPOSIO_TOOLKITS_API?.trim() ?? ""];
  if (parentEnv.COMPOSIO_API_KEY && composioApis.every((api) => /^http:\/\/127\.0\.0\.1:\d{1,5}\//.test(api))) {
    [childEnv.OPENPALS_COMPOSIO_API, childEnv.OPENPALS_COMPOSIO_TOOLKITS_API] = composioApis;
    childEnv.COMPOSIO_API_KEY = parentEnv.COMPOSIO_API_KEY;
  }
  const tregUrl = parentEnv.OPENPALS_TREG_URL?.trim() ?? "";
  if (/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(tregUrl)) childEnv.OPENPALS_TREG_URL = tregUrl;
  // Loopback only, for harness mechanics: a fake ElevenLabs the measurement
  // substrate can drive without a key. Never a real address.
  const elevenApi = parentEnv.OPENPALS_ELEVENLABS_API?.trim() ?? "";
  if (/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(elevenApi)) childEnv.OPENPALS_ELEVENLABS_API = elevenApi;
  // Live calls need Pro; without it the fixture refuses a call with 402 needsPro.
  if (parentEnv.OPENPALS_PRO_PLAN?.trim() === "1") childEnv.OPENPALS_PRO_PLAN = "1";
  // Arms the one-shot audio-append failure inside the fixture server.
  if (parentEnv.OPENPALS_TEST_FAIL_AUDIO_APPEND_ONCE) {
    childEnv.OPENPALS_TEST_FAIL_AUDIO_APPEND_ONCE = parentEnv.OPENPALS_TEST_FAIL_AUDIO_APPEND_ONCE;
  }
  // The Claude broker's approval deadline fires on a marker file, not after 15 minutes.
  if (parentEnv.OPENPALS_TEST_APPROVAL_CLOCK === "1") childEnv.OPENPALS_TEST_APPROVAL_CLOCK = "1";
  // The stall watchdog fires on a marker file, not after 20 minutes of silence.
  if (parentEnv.OPENPALS_TEST_STALL_CLOCK === "1") childEnv.OPENPALS_TEST_STALL_CLOCK = "1";
  // The first-reply rescue's delay in ms, so a check need not sit through 20 s of silence.
  if (/^\d{1,6}$/.test(parentEnv.OPENPALS_FIRST_REPLY_NOTICE_MS ?? "")) childEnv.OPENPALS_FIRST_REPLY_NOTICE_MS = parentEnv.OPENPALS_FIRST_REPLY_NOTICE_MS;
  // How long a tool call may hold the person's message unread, in ms, so a check need not sit through a minute.
  if (/^\d{1,6}$/.test(parentEnv.OPENPALS_PERSON_FIRST_MS ?? "")) childEnv.OPENPALS_PERSON_FIRST_MS = parentEnv.OPENPALS_PERSON_FIRST_MS;
  // How often @devs reports are asked about, in ms, so a check sees a fix arrive without an hour's wait.
  if (/^\d{1,7}$/.test(parentEnv.OPENPALS_DEVS_STATUS_MS ?? "")) childEnv.OPENPALS_DEVS_STATUS_MS = parentEnv.OPENPALS_DEVS_STATUS_MS;
  // The quiet-status knobs in ms, so a long tool call shows its sign of life without a minute's wait.
  for (const knob of ["OPENPALS_COMPUTER_IDLE_HANDOVER_MS", "OPENPALS_ACP_QUIET_NOTICE_MS", "OPENPALS_ACP_QUIET_TICK_MS"] as const) {
    if (/^\d{1,7}$/.test(parentEnv[knob] ?? "")) childEnv[knob] = parentEnv[knob];
  }
  // The UI checks drive this fixture from a real browser, as `pnpm dev` does; OPENPALS_DEV_TRUST_LOCAL_BROWSER=0 tests the sign-in.
  if (parentEnv.OPENPALS_DEV_TRUST_LOCAL_BROWSER !== "0") childEnv.OPENPALS_DEV_TRUST_LOCAL_BROWSER = "1";
  // Desktop mode: the owner capability the app would hand the server.
  if (parentEnv.OPENPALS_TEST_DESKTOP_OWNER_TOKEN) {
    childEnv.OPENPALS_TEST_DESKTOP_OWNER_TOKEN = parentEnv.OPENPALS_TEST_DESKTOP_OWNER_TOKEN;
    childEnv.OPENPALS_DESKTOP_PARENT = "1";
  }
  // The driver record the app hands its own server: without it, no server may use this computer.
  if (parentEnv.OPENPALS_TEST_DESKTOP_CUA_CONNECTION) childEnv.OPENPALS_TEST_DESKTOP_CUA_CONNECTION = parentEnv.OPENPALS_TEST_DESKTOP_CUA_CONNECTION;
  return childEnv;
}

/** The fixture hooks its environment asks for, then the server. */
export function verificationServerArgs(childEnv: NodeJS.ProcessEnv): string[] {
  const hook = (file: string) => ["--import", pathToFileURL(join(ROOT, "server", "testing", file)).href];
  return [
    "--experimental-strip-types",
    ...(childEnv.OPENPALS_TEST_FAIL_AUDIO_APPEND_ONCE === "1" ? hook("fail-audio-append-once.mjs") : []),
    ...(childEnv.OPENPALS_TEST_DESKTOP_OWNER_TOKEN || childEnv.OPENPALS_TEST_DESKTOP_CUA_CONNECTION ? hook("desktop-parent.mjs") : []),
    ...(childEnv.OPENPALS_TEST_APPROVAL_CLOCK === "1" ? hook("approval-clock-hooks.mjs") : []),
    ...(childEnv.OPENPALS_TEST_STALL_CLOCK === "1" ? hook("stall-clock-hooks.mjs") : []),
    join(ROOT, "server", "index.ts"),
  ];
}

/** Start one foreground-owned, fake-engine server with no access to user data. */
export async function launchVerificationServer(
  parentEnv: NodeJS.ProcessEnv = process.env,
  signal?: AbortSignal,
  /** Fake command-line tools on the server's PATH, and the built UI it serves. */
  fakeTools?: { binDir: string; staticDir: string },
  browser?: { binaryPath: string; executablePath: string },
  room?: { scripted: boolean },
  /** Optional repository-owned fake providers for multi-engine setup checks. */
  extraProviders: Array<"codex" | "cline" | "copilot" | "customAcp" | "opencode" | "kimi"> = [],
  /** Programmatic tests only: an owned loopback Boat provider, never a live account. */
  boatFixtureApi?: string,
  /** Programmatic web UI qualification against the fixture's static server. */
  staticDir?: string,
): Promise<VerificationServer> {
  if (boatFixtureApi) {
    if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(boatFixtureApi)) {
      throw new ControlOpenpalsError("Boat verification requires an explicit loopback HTTP provider");
    }
    try { new URL(boatFixtureApi); }
    catch { throw new ControlOpenpalsError("Boat verification requires a valid loopback port"); }
  }
  // OPENPALS_TEST_PORTS=19975-19999 keeps a recipe's fixture in a range of its own.
  const range = /^(\d+)-(\d+)$/.exec((parentEnv.OPENPALS_TEST_PORTS ?? process.env.OPENPALS_TEST_PORTS)?.trim() ?? "");
  const port = range ? await freePortBlock([0, 1], Number(range[1]), Number(range[2]) - Number(range[1])) : await freePortBlock([0, 1]);
  if (signal?.aborted) throw new ControlOpenpalsError("verification launch cancelled");
  const url = `http://127.0.0.1:${port}`;
  // Native browser daemons use UNIX sockets, and a macOS temp home can exceed
  // their path limit.
  const dataDir = mkdtempSync(join(browser && process.platform !== "win32" ? "/tmp" : tmpdir(), "openpals-verify-data-"));
  const fixtureTemp = join(dataDir, "tmp");
  const fixtureDumpPath = join(dataDir, "fake-claude-dump.json");
  mkdirSync(fixtureTemp, { recursive: true });
  const evidenceDir = join(tmpdir(), "openpals-verification-evidence");
  mkdirSync(evidenceDir, { recursive: true });
  const logPath = join(evidenceDir, `server-${Date.now()}-${process.pid}.log`);
  writeFileSync(join(dataDir, "config.json"), JSON.stringify({
    ...(boatFixtureApi ? { box: { token: "box_verification_fixture" } } : {}),
    // A setup card's answers would be one more engine call at every new bot, taking replies a test scripts for its turns.
    features: { smartSetupChoices: false },
    instances: {
      ...(extraProviders.includes("kimi") ? { kimi: {
        driver: "kimiAgent", displayName: "Verification Kimi",
        config: { cli: fileURLToPath(new URL("../server/testing/fake-acp-cli.ts", import.meta.url)) },
      } } : {}),
      ...(extraProviders.includes("codex") ? { codex: {
        driver: "codex", displayName: "Verification Codex", config: { cli: fileURLToPath(new URL("../server/testing/fake-codex-app-server.ts", import.meta.url)) },
      } } : {}),
      ...(extraProviders.includes("cline") ? { cline: {
        driver: "clineAgent", displayName: "Verification Cline",
        config: { cli: fileURLToPath(new URL("../server/testing/fake-acp-cli.ts", import.meta.url)) },
        environment: { CLINE_PROVIDER: "openai-compatible", CLINE_MODEL: "fixture-model", CLINE_API_KEY: "fixture-only",
          FAKE_ACP_DUMP: join(dataDir, "cline-launch.json") },
      } } : {}),
      ...(extraProviders.includes("copilot") ? { githubCopilot: {
        driver: "copilotAgent", displayName: "Verification Copilot",
        config: { cli: fileURLToPath(new URL("../server/testing/fake-acp-cli.ts", import.meta.url)) },
        environment: { FAKE_ACP_MODELS: "auto,claude-haiku-4.5,gpt-5.6-luna", FAKE_ACP_REJECT_STDIO_MCP: "1",
          FAKE_ACP_DUMP: join(dataDir, "copilot-launch.json") },
      } } : {}),
      // A real OpenCode the recipe downloaded and verified itself; it runs in this fixture's temporary home.
      ...(extraProviders.includes("opencode") && parentEnv.OPENPALS_VERIFY_OPENCODE_CLI ? { opencode: {
        driver: "opencodeGo", displayName: "Verification OpenCode", config: { cli: parentEnv.OPENPALS_VERIFY_OPENCODE_CLI },
      } } : {}),
      ...(extraProviders.includes("customAcp") ? { myAgent: {
        driver: "customAcp", displayName: "Verification custom ACP",
        config: { cli: fileURLToPath(new URL("../server/testing/fake-acp-cli.ts", import.meta.url)) },
        environment: { FAKE_ACP_MODELS: "fixture-fast,fixture-deep", FAKE_ACP_DUMP: join(dataDir, "custom-acp-launch.json") },
      } } : {}),
      claude: {
        driver: "claudeAgent",
        displayName: "Verification fixture",
        config: { cli: FAKE_CLI },
        ...(room?.scripted ? { environment: { FAKE_CLAUDE_ROOM_PLAN: join(dataDir, "room-plan.json") } } : {}),
      },
    },
  }, null, 2));

  const log = openSync(logPath, "a", 0o600);
  const childEnv = verificationServerEnvironment(parentEnv, dataDir, port);
  if (fakeTools) Object.assign(childEnv, {
    OPENPALS_EXTRA_PATH: [fakeTools.binDir, ...(process.platform === "win32" ? [join(childEnv.SYSTEMROOT || "C:\\Windows", "System32")] : [])].join(delimiter),
    OPENPALS_STATIC_DIR: fakeTools.staticDir,
  });
  if (browser) Object.assign(childEnv, {
    OPENPALS_AGENT_BROWSER_PATH: browser.binaryPath,
    AGENT_BROWSER_EXECUTABLE_PATH: browser.executablePath,
  });
  if (boatFixtureApi) childEnv.OPENPALS_BOAT_API = boatFixtureApi;
  if (staticDir) childEnv.OPENPALS_STATIC_DIR = staticDir;
  const child = spawn(process.execPath, verificationServerArgs(childEnv), {
    cwd: ROOT,
    env: childEnv,
    stdio: ["ignore", log, log],
  });
  closeSync(log);

  // A CI runner's temporary folder goes with the runner, so a failed start carries the end of the server's log.
  const logTail = () => {
    try {
      return `\n${readFileSync(logPath, "utf8").slice(-2_000)}`;
    } catch {
      return "";
    }
  };
  const deadline = Date.now() + hostTimeout(20_000);
  try {
    for (;;) {
      if (signal?.aborted) throw new ControlOpenpalsError("verification launch cancelled");
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`verification server exited before it was ready; see ${logPath}${logTail()}`);
      }
      try {
        const timeout = AbortSignal.timeout(1_000);
        const response = await fetch(`${url}/api/health`, {
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        const body = response.ok ? await response.json() as { app?: string } : null;
        if (body?.app === "openmausbot") break;
      } catch {
      }
      if (Date.now() >= deadline) throw new Error(`verification server did not become ready; see ${logPath}${logTail()}`);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  } catch (error) {
    await waitForExit(child, { signal: "SIGTERM" });
    await removeTempDir(dataDir);
    throw error;
  }

  // A new server starts with no bots; the suites start from one ordinary bot with a pinned name.
  try {
    const send = async (route: string, method: string, body: unknown) => {
      const timeout = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
      const response = await fetch(`${url}${route}`, {
        method,
        headers: { "content-type": "application/json", origin: url },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (!response.ok) throw new Error(`verification starter ${method} ${route} failed (${response.status}); see ${logPath}`);
      return await response.json() as { bot: { id: string } };
    };
    await send("/api/bots", "POST", { name: FIXTURE_STARTER_BOT_NAME });
  } catch (error) {
    await waitForExit(child, { signal: "SIGTERM" });
    await removeTempDir(dataDir);
    throw error;
  }

  let closed = false;
  return {
    info: { url, pid: child.pid!, dataDir, logPath },
    fixtureDumpPath,
    child,
    async close() {
      if (closed) return;
      closed = true;
      await waitForExit(child, { signal: "SIGTERM" });
      await removeTempDir(dataDir);
    },
  };
}

export function controlResultSucceeded(command: string, result: unknown): boolean {
  if (command === "doctor") return (result as { ok?: unknown })?.ok === true;
  if (command === "wait") return (result as { status?: unknown })?.status === "settled";
  if (command === "ui" || command === "run" || command === "team") return (result as { ok?: unknown })?.ok !== false;
  return true;
}

/** pnpm swallows Ctrl-C; a launcher that owns processes must get the signal itself. */
function requireForegroundTerminal(command: string): void {
  if (process.env.npm_lifecycle_event === "control:openpals") {
    throw new ControlOpenpalsError(
      `${command} must own the terminal directly so Ctrl-C can clean up its children`,
      `run \`node --experimental-strip-types scripts/control-openpals.ts ${command}\``,
    );
  }
}

async function main() {
  const command = process.argv[2] ?? "help";
  if (command === "ui" && process.argv[3] === "launch") {
    requireForegroundTerminal("ui launch");
    await launchUi(process.argv.slice(4));
    return;
  }
  if (command === "launch") {
    requireForegroundTerminal("launch");
    const startup = new AbortController();
    const cancelStartup = () => startup.abort();
    process.once("SIGINT", cancelStartup);
    process.once("SIGTERM", cancelStartup);
    let session: VerificationServer;
    try {
      session = await launchVerificationServer(process.env, startup.signal);
    } finally {
      process.removeListener("SIGINT", cancelStartup);
      process.removeListener("SIGTERM", cancelStartup);
    }
    process.stdout.write(`${JSON.stringify({ ok: true, ...session.info }, null, 2)}\n`);
    await new Promise<void>((resolve) => {
      let stopping = false;
      const stop = () => {
        if (stopping) return;
        stopping = true;
        void session.close().finally(resolve);
      };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
      session.child.once("close", () => {
        if (!stopping) {
          stopping = true;
          process.exitCode = 1;
          process.stderr.write(`${JSON.stringify({
            ok: false,
            error: `verification server exited unexpectedly; see ${session.info.logPath}`,
          }, null, 2)}\n`);
          void removeTempDir(session.info.dataDir).finally(resolve);
        }
      });
    });
    return;
  }
  const result = await runControlOpenpals(process.argv.slice(2));
  process.stdout.write(typeof result === "string" ? `${result}\n` : `${JSON.stringify(result, null, 2)}\n`);
  if (!controlResultSucceeded(command, result)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const failure = error instanceof HeadlessError
      ? { ok: false, error: error.message, ...(error.hint ? { hint: error.hint } : {}) }
      : { ok: false, error: error instanceof Error ? error.message : String(error) };
    process.stderr.write(`${JSON.stringify(failure, null, 2)}\n`);
    process.exitCode = 1;
  });
}
