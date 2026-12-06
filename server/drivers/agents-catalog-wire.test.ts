// Pins the agents proxy's tools/list wire byte for byte, from source and from the bundle, and budgets its
// size: every engine converts this JSON for its provider, and it rides every turn. To change a tool on
// purpose, run with UPDATE_AGENTS_CATALOG_GOLDENS=1, review the golden diff, and move BUDGET_BASELINE by hand.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { waitForExit } from "../testing/cleanup.ts";
import { availableTools, catalogProfileFromEnv } from "./agents-catalog.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROXY_SOURCE = join(HERE, "agents-proxy.ts");
const GOLDENS = join(HERE, "agents-catalog-goldens");
const UPDATE = process.env.UPDATE_AGENTS_CATALOG_GOLDENS === "1";

interface Profile {
  env: Record<string, string>;
}

const flag = (on: boolean) => (on ? "1" : "0");

/** Every combination agentsIntegration() can produce; every one is a direct chat whose bot may pick its computer, unless
 * it says otherwise. */
function profiles(): Record<string, Profile> {
  const all: Record<string, Profile> = {};
  for (const skills of [false, true]) {
    for (const voice of [false, true]) {
      const name = [skills && "skills", voice && "voice"].filter(Boolean).join("+") || "default";
      all[name] = {
        env: {
          OPENPALS_SKILL_AUTHORING_ENABLED: flag(skills),
          OPENPALS_VOICE_NOTES: flag(voice),
          OPENPALS_COMPUTER_SELECTION: "1",
        },
      };
    }
  }
  all["skills+voice+escalations"] = { env: { ...all["skills+voice"]!.env, OPENPALS_ESCALATIONS: "1" } };
  // Research is on only with a treg key and the bot's switch; the fullest profile carries it.
  all["skills+voice+escalations+x"] = { env: { ...all["skills+voice+escalations"]!.env, OPENPALS_X_RESEARCH: "1", OPENPALS_RESEARCH: "1" } };
  all["default+legacy-switches"] = {
    env: { ...all.default!.env, OPENPALS_ROOM_TURN: "1", OPENPALS_OWN_THREAD_CREATION: "1", OPENPALS_EXTERNAL_RUNTIME: "1", OPENPALS_ACTIVE_WAITS: "0", OPENPALS_CHIEF_OF_STAFF: "1" },
  };
  // A chat that can never pick its computer: its Works on is Off, or it works on its team's computer. A room is one too.
  all["default+no-computer-pick"] = { env: { ...all.default!.env, OPENPALS_COMPUTER_SELECTION: "0" } };
  all["default+room"] = { env: { ...all.default!.env, OPENPALS_COMPUTER_SELECTION: "0", OPENPALS_ROOM: "1" } };
  return all;
}

const PROFILES = profiles();
const TEAM_TOOLS = ["create_bot", "list_team_setup", "list_team_library", "propose_team_setup", "propose_bot_deletion", "manage_room", "retry_thread"];
const TEAMWORK_TOOLS = ["list_room_targets", "coordinate_bots", "assignment_status", "list_bots", "list_rooms", "list_threads", "close_thread", "start_thread", "post_to_room"];
const RESEARCH_TOOLS = ["x_search", "research_search", "research_endpoint", "research_call"];
/** The fullest profile, checked in whole; every other one is pinned by tool names, bytes and sha256. */
const FULL = "skills+voice+escalations+x";

/** Bytes when the budget was last set; a profile may move at most 2% either way (lower it to lock in a win). */
const BUDGET_BASELINE: Record<string, number> = {
  "default": 53528,
  "voice": 54309,
  "skills": 56341,
  "skills+voice": 57122,
  "skills+voice+escalations": 57919,
  "skills+voice+escalations+x": 61747,
  "default+legacy-switches": 53528,
  "default+no-computer-pick": 52351,
  "default+room": 45137,
};

const RPC_PREFIX = '{"jsonrpc":"2.0","id":1,"result":';

/** One tools/list `result` from a fresh proxy, sliced out of the raw stdout line, never re-serialized. */
async function toolsListWire(entry: string, env: Record<string, string>): Promise<string> {
  // A developer shell or an Openpals turn can carry OPENPALS_* switches; the profile must be the only source.
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("OPENPALS_")));
  const child = spawn(process.execPath, [entry], {
    env: { ...inherited, OPENPALS_HARNESS_URL: "http://127.0.0.1:9", OPENPALS_BOT_ID: "bot-golden", OPENPALS_THREAD_ID: "thread-golden", OPENPALS_COMMS_TOKEN: "unused", OPENPALS_TURN_DEPTH: "0", ...env },
    stdio: ["pipe", "pipe", "inherit"],
  });
  try {
    const line = await new Promise<string>((resolve, reject) => {
      let buffer = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        buffer += chunk;
        const newline = buffer.indexOf("\n");
        if (newline !== -1) resolve(buffer.slice(0, newline));
      });
      child.on("error", reject);
      child.on("exit", (code) => reject(new Error(`agents proxy exited (${code}) before answering tools/list`)));
      // stdin stays open until the answer is read: on Windows a pipe write in flight dies with the proxy.
      child.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n');
    });
    expect(line.startsWith(RPC_PREFIX) && line.endsWith("}")).toBe(true);
    return line.slice(RPC_PREFIX.length, -1);
  } finally {
    await waitForExit(child, { signal: "SIGTERM" });
  }
}

async function wireForEveryProfile(entry: string): Promise<Record<string, string>> {
  const names = Object.keys(PROFILES);
  const wires = await Promise.all(names.map((name) => toolsListWire(entry, PROFILES[name]!.env)));
  return Object.fromEntries(names.map((name, index) => [name, wires[index]!]));
}

const bytes = (text: string) => Buffer.byteLength(text, "utf8");
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
type Tool = { name: string };
const toolsOf = (wire: string) => (JSON.parse(wire) as { tools: Tool[] }).tools;

const goldenPath = join(GOLDENS, "full.tools-list.json");
const manifestPath = join(GOLDENS, "profiles.json");
// Pretty-printed for readable diffs and compared after JSON.parse, so a CRLF checkout cannot fail them.
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path: string, value: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

const manifestOf = (wires: Record<string, string>) =>
  Object.fromEntries(Object.entries(wires).map(([name, wire]) => [
    name,
    { bytes: bytes(wire), sha256: sha256(wire), tools: toolsOf(wire).map((tool) => tool.name) },
  ]));

let wires: Record<string, string> = {};

beforeAll(async () => {
  wires = await wireForEveryProfile(PROXY_SOURCE);
  if (UPDATE) {
    writeJson(goldenPath, JSON.parse(wires[FULL]!));
    writeJson(manifestPath, manifestOf(wires));
  }
}, 120_000);

describe("agents proxy tools/list golden", () => {
  it("round-trips through JSON.parse unchanged, so a parsed golden can stand for the bytes", () => {
    for (const wire of Object.values(wires)) expect(JSON.stringify(JSON.parse(wire))).toBe(wire);
  });

  it("the fullest profile is byte-identical to its golden", () => {
    const golden = readJson(goldenPath);
    const wire = wires[FULL]!;
    expect(JSON.parse(wire)).toEqual(golden);
    expect(wire).toBe(JSON.stringify(golden));
  });

  it("offers the three wait tools right after the trigger tools in every chat, with or without a wait, and none in a room", () => {
    for (const [name, wire] of Object.entries(wires)) {
      const names = toolsOf(wire).map((tool) => tool.name);
      const at = names.indexOf("delete_trigger");
      expect(at, name).toBeGreaterThan(-1);
      const waits = PROFILES[name]!.env.OPENPALS_ROOM === "1" ? [] : ["wait_until", "list_waits", "cancel_wait"];
      expect(names.slice(at + 1, at + 1 + waits.length), name).toEqual(waits);
      expect(names.filter((tool) => /wait/.test(tool) && tool !== "assignment_status"), name).toEqual(waits);
    }
  });

  it("every profile matches its pinned tool names, byte count and sha256", () => {
    expect(manifestOf(wires)).toEqual(readJson(manifestPath));
  });

  it("every profile is a by-name subset of the full golden, tool bytes included", () => {
    const full = new Map(toolsOf(wires[FULL]!).map((tool) => [tool.name, JSON.stringify(tool)]));
    for (const name of Object.keys(PROFILES)) {
      for (const tool of toolsOf(wires[name]!)) {
        expect(JSON.stringify(tool), `${name}: ${tool.name}`).toBe(full.get(tool.name));
      }
    }
  });

  it("gives every turn the one teamwork surface, with start_thread on the bot itself", () => {
    type SchemaTool = Tool & { description: string; inputSchema: { properties: Record<string, { enum?: string[]; description?: string }> } };
    for (const [name, wire] of Object.entries(wires)) {
      const tools = new Map((toolsOf(wire) as SchemaTool[]).map((tool) => [tool.name, tool]));
      for (const tool of TEAMWORK_TOOLS) expect(tools.has(tool), `${name}: ${tool}`).toBe(true);
      for (const alias of ["delegate_bot", "ask_bot", "send_to_bot", "check_delegation", "wait_delegation"]) expect(tools.has(alias), `${name}: ${alias}`).toBe(false);
      expect(JSON.stringify([...tools.values()])).not.toMatch(/Deprecated alias|works for this release/);
      const coordinate = tools.get("coordinate_bots")!.inputSchema.properties;
      expect(Object.keys(coordinate)).toEqual(["group_id", "bot_ids", "message", "reason", "rework", "thread", "title", "in_my_folder", "reply", "consult", "done_when", "answers"]);
      expect(coordinate.thread).toMatchObject({ type: "string", description: expect.stringContaining("threadId") });
      expect(coordinate.thread!.enum).toBeUndefined();
      expect(coordinate.reply!.enum).toEqual(["resume", "none"]);
      expect(Object.keys(tools.get("assignment_status")!.inputSchema.properties)).toEqual(["id", "wait_ms"]);
      expect(tools.get("start_thread")!.inputSchema.properties.bot_id).toBeUndefined();
      expect(wire).not.toMatch(/Brief synchronous consultation|DEFAULT FOR ASSIGNING WORK|BLOCKING status tool/);
    }
  });

  // Providers cache a prompt from its start, tools first: one bot's id in a schema makes every other bot rewrite the whole list.
  it("lists the same bytes for two bots", () => {
    const lists = ["bot-one", "bot-two"].map((botId) => JSON.stringify(availableTools({ ...catalogProfileFromEnv({}), botId })));
    expect(lists[1]).toBe(lists[0]);
    expect(lists[0]).not.toContain("bot-one");
  });

  it("mounts raise_escalation only where escalations are on", () => {
    const names = (wire: string) => toolsOf(wire).map((tool) => tool.name);
    expect(names(wires["skills+voice+escalations"]!).filter((tool) => tool !== "raise_escalation")).toEqual(names(wires["skills+voice"]!));
    for (const [name, profile] of Object.entries(PROFILES)) {
      expect(names(wires[name]!).includes("raise_escalation"), name).toBe(profile.env.OPENPALS_ESCALATIONS === "1");
    }
  });

  it("ignores the switches that once picked a catalog profile", () => {
    expect(wires["default+legacy-switches"]).toBe(wires.default);
    const profile = catalogProfileFromEnv({ OPENPALS_BOT_ID: "bot-golden", OPENPALS_CHIEF_OF_STAFF: "1", OPENPALS_COMPUTER_SELECTION: "1", OPENPALS_ROOM_TURN: "1", OPENPALS_OWN_THREAD_CREATION: "1", OPENPALS_EXTERNAL_RUNTIME: "1", OPENPALS_ACTIVE_WAITS: "0" });
    expect(JSON.stringify({ tools: availableTools(profile) })).toBe(wires.default);
    expect(profile).not.toHaveProperty("activeWaits");
    expect(profile).not.toHaveProperty("chief");
    expect(profile).not.toHaveProperty("coordinating");
    expect(profile).not.toHaveProperty("externalRuntime");
    expect(profile).not.toHaveProperty("ownThreadCreation");
  });

  it("gives every bot the team tools, and for_bot_id on another bot's profile or model", () => {
    type SchemaTool = Tool & { description: string; inputSchema: { properties: Record<string, unknown> } };
    for (const [name, wire] of Object.entries(wires)) {
      const tools = new Map((toolsOf(wire) as SchemaTool[]).map((tool) => [tool.name, tool]));
      for (const tool of TEAM_TOOLS) expect(tools.has(tool), `${name}: ${tool}`).toBe(true);
      for (const tool of ["propose_profile", "propose_model", "trigger_info", "trigger", "delete_trigger"]) {
        expect(tools.get(tool)!.inputSchema.properties, `${name}: ${tool}`).toHaveProperty("for_bot_id");
      }
      expect(wire, name).not.toMatch(/Chief/);
    }
  });

  it("leaves out only what a room, and a chat that can never pick its computer, would be refused", () => {
    const names = (name: string) => toolsOf(wires[name]!).map((tool) => tool.name);
    expect(names("default+no-computer-pick")).toEqual(names("default").filter((tool) => tool !== "select_computer"));
    expect(names("default+room")).toEqual(names("default").filter((tool) => !["select_computer", "show_widget", "show_html", "wait_until", "list_waits", "cancel_wait"].includes(tool)));
    for (const [name, profile] of Object.entries(PROFILES)) {
      expect(names(name).includes("select_computer"), name).toBe(profile.env.OPENPALS_COMPUTER_SELECTION === "1");
      expect(names(name).includes("show_widget"), name).toBe(profile.env.OPENPALS_ROOM !== "1");
      expect(names(name).includes("wait_until"), name).toBe(profile.env.OPENPALS_ROOM !== "1");
    }
  });

  it("shows the X and research tools only where research is on, and adds nothing else", () => {
    for (const [name, profile] of Object.entries(PROFILES)) {
      const names = toolsOf(wires[name]!).map((tool) => tool.name);
      for (const tool of RESEARCH_TOOLS) expect(names.includes(tool), `${name}: ${tool}`).toBe(profile.env.OPENPALS_X_RESEARCH === "1" && profile.env.OPENPALS_RESEARCH === "1");
    }
    const switchedOn = Object.keys(PROFILES).filter((name) => name.endsWith("+x"));
    expect(switchedOn).toHaveLength(1);
    for (const name of switchedOn) {
      const without = toolsOf(wires[name.slice(0, -"+x".length)]!).map((tool) => tool.name);
      expect(toolsOf(wires[name]!).map((tool) => tool.name).filter((tool) => !RESEARCH_TOOLS.includes(tool))).toEqual(without);
      // X without research: x_search alone, and nothing else changes.
      const xOnly = availableTools(catalogProfileFromEnv({ OPENPALS_BOT_ID: "bot-golden", ...PROFILES[name]!.env, OPENPALS_RESEARCH: "0" })).map((tool) => tool.name);
      expect(xOnly).toEqual(toolsOf(wires[name]!).map((tool) => tool.name).filter((tool) => tool === "x_search" || !RESEARCH_TOOLS.includes(tool)));
    }
  });

  it("is what the catalog module computes in-process, so another front end mounts the same tools", () => {
    for (const [name, profile] of Object.entries(PROFILES)) {
      const tools = availableTools(catalogProfileFromEnv({ OPENPALS_BOT_ID: "bot-golden", ...profile.env }));
      expect(JSON.stringify({ tools }), name).toBe(wires[name]);
    }
  });

  it("writes the trigger fields out once, for every action of the trigger tool", () => {
    type TriggerTool = Tool & { inputSchema: { properties: Record<string, unknown> } };
    const trigger = toolsOf(wires[FULL]!).find((tool) => tool.name === "trigger") as TriggerTool;
    expect(Object.keys(trigger.inputSchema.properties)).toEqual(expect.arrayContaining(["action", "trigger_id", "when", "name", "instructions", "schedule", "run_on", "timeout_minutes", "clear_timeout", "continuity", "overlap", "run_on_startup", "for_bot_id"]));
    expect(trigger.inputSchema.properties).not.toHaveProperty("changes");
    for (const wire of Object.values(wires)) expect(wire.match(/"every_minutes":/g)).toHaveLength(1);
  });

  it("uses no JSON-Schema keyword a provider conversion is known to drop or mangle", () => {
    for (const [name, wire] of Object.entries(wires)) {
      expect(wire.match(/"(\$ref|\$defs|definitions|oneOf|anyOf|allOf)":/g), name).toBeNull();
    }
  });
});

describe("agents proxy tools/list from the packaged bundle", () => {
  let directory = "";
  afterAll(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  it("serves the same bytes with no source tree beside it", async () => {
      // Same esbuild options as scripts/bundle-server.mjs: the proxy runs as its own process from one inlined file.
    directory = realpathSync(mkdtempSync(join(tmpdir(), "openpals-agents-proxy-bundle-")));
    await build({
      entryPoints: [PROXY_SOURCE],
      bundle: true,
      platform: "node",
      target: "node20",
      format: "esm",
      outbase: join(HERE, ".."),
      outdir: directory,
      logLevel: "silent",
    });
    const bundled = join(directory, "drivers", "agents-proxy.js");
    expect(existsSync(bundled)).toBe(true);
    expect(readFileSync(bundled, "utf8")).not.toMatch(/from\s+["']\.{1,2}\//);
    expect(await wireForEveryProfile(bundled)).toEqual(wires);
  }, 120_000);
});

describe("agents proxy tools/list wire size", () => {
  it("prints per-tool and total UTF-8 bytes", () => {
    const shown = [FULL, "default"];
    const perTool = new Map<string, Record<string, number>>();
    for (const name of shown) {
      for (const tool of toolsOf(wires[name]!)) {
        perTool.set(tool.name, { ...perTool.get(tool.name), [name]: bytes(JSON.stringify(tool)) });
      }
    }
    const largest = (sizes: Record<string, number>) => Math.max(...Object.values(sizes));
    const rows = [...perTool.entries()].sort((a, b) => largest(b[1]) - largest(a[1]));
    const lines = [
      "agents proxy tools/list, UTF-8 bytes of the serialized result",
      "",
      "total per profile:",
      ...Object.entries(wires).map(([name, wire]) => `  ${String(bytes(wire)).padStart(6)}  ${String(toolsOf(wire).length).padStart(2)} tools  ${name}`),
      "",
      `per tool (${shown.join(" | ")}); every other profile is a by-name subset with identical tool bytes:`,
      ...rows.map(([tool, sizes]) => `  ${shown.map((name) => String(sizes[name] ?? "-").padStart(6)).join(" ")}  ${tool}`),
    ];
    console.log(lines.join("\n"));
    expect(rows.length).toBeGreaterThan(0);
  });

  it.each(Object.keys(PROFILES))("%s stays within 2% of its budget baseline", (name) => {
    const baseline = BUDGET_BASELINE[name];
    expect(baseline, `${name} has no BUDGET_BASELINE entry`).toBeTypeOf("number");
    const actual = bytes(wires[name]!);
    expect(actual, `${name} grew past its budget (${baseline} + 2%). Trim the catalog, or raise BUDGET_BASELINE on purpose.`)
      .toBeLessThanOrEqual(Math.floor(baseline! * 1.02));
    expect(actual, `${name} shrank by more than 2%. Lower BUDGET_BASELINE to ${actual} so the saving cannot creep back.`)
      .toBeGreaterThanOrEqual(Math.ceil(baseline! * 0.98));
  });
});
