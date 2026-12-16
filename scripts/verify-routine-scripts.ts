// A bot's routine script through the real trigger tool, card, scheduler and renderer, only in a disposable home.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CHECK_BOOT_HOLD_MS } from "../server/routine-check-pacing.ts";
import { waitForExit } from "../server/testing/cleanup.ts";
import { launchVerificationServer, runControlOpenpals } from "./control-openpals.ts";
import { fixtureApi, mountPreview, parkUntilSignal, type MountedPreview } from "./testing/preview-fixture.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const startedAt = Date.now();
const fixture = await launchVerificationServer();
let ui: MountedPreview | undefined;
const api = fixtureApi(fixture.info.url, { headers: { origin: fixture.info.url } });
let stopped = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => { stopped = true; });
const report = (step: string, detail: unknown) => console.log(JSON.stringify({ step, ...detail as object }));
async function until<T>(read: () => Promise<T | undefined | false>, seconds = 30): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (stopped) throw new Error("Stopped before the fixture finished");
    if (Date.now() > deadline) throw new Error(`Fixture timed out; see ${fixture.info.logPath}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
const SCRIPT = [
  "const read = await tools.shell(\"cat \" + args.signal);",
  "const signal = read.output.trim();",
  "console.log(\"CI is\", signal);",
  "if (signal === \"yellow\") return { state: { checks: runs + 1 }, remind: { text: \"CI is slow on main today\" } };",
  "if (signal !== \"red\") return { state: { checks: runs + 1 } };",
  "return { state: { checks: runs + 1 }, send: { prompt: \"CI is red on main\" } };",
].join("\n");
try {
  const control = (args: string[]) => runControlOpenpals([...args, "--url", fixture.info.url]);
  await control(["new-bot", "--name", "Pepper"]);
  const pepper = (await api("GET", "/api/bots")).bots.find((bot: { name: string }) => bot.name === "Pepper");
  const fullAccess = process.argv.includes("--full");
  await api("PATCH", `/api/bots/${pepper.id}`, { approvalMode: fullAccess ? "full" : "ask" });
  const gate = join(fixture.info.dataDir, "setup-finished");
  const engineTurns = join(fixture.info.dataDir, "engine-turns.log");
  const signal = join(fixture.info.dataDir, "ci-signal.txt");
  writeFileSync(signal, "green\n");
  writeFileSync(engineTurns, "");
  const wrapper = join(fixture.info.dataDir, "routine-script-claude.mjs");
  writeFileSync(wrapper, [
    "#!/usr/bin/env node",
    'import { appendFileSync, existsSync } from "node:fs";',
    `appendFileSync(${JSON.stringify(engineTurns)}, process.argv.slice(2).filter((arg) => arg.startsWith("--")).join(" ") + "\\n");`,
    `process.env.FAKE_CLAUDE_MODE = existsSync(${JSON.stringify(gate)}) ? "happy" : "slow";`,
    `process.env.FAKE_CLAUDE_SLOW_FINISH_GATE = ${JSON.stringify(gate)};`,
    `await import(${JSON.stringify(pathToFileURL(join(root, "server/testing/fake-claude-cli.ts")).href)});`,
  ].join("\n"), { mode: 0o700 });
  await api("PATCH", "/api/instances/claude", { cli: wrapper });
  const engineCalls = () => readFileSync(engineTurns, "utf8").split("\n").filter(Boolean);
  const botTurns = (calls: string[]) => calls.filter((flags) => flags.includes("--session-id")).length;
  await control(["send", "--bot", pepper.id, "--text", "Check CI every 5 minutes and wake me when it fails."]);
  await until(async () => existsSync(fixture.fixtureDumpPath));
  const captured = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8")).mcpConfig.mcpServers.agents;
  const proxy = spawn(process.execPath, ["--experimental-strip-types", join(root, "server/drivers/agents-proxy.ts")], {
    env: { HOME: fixture.info.dataDir, USERPROFILE: fixture.info.dataDir, PATH: dirname(process.execPath), ...captured.env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  try {
    const reply = new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("trigger call timed out")), 15_000);
      const lines = createInterface({ input: proxy.stdout });
      lines.on("line", (line) => {
        const response = JSON.parse(line);
        if (response.id === 1) { clearTimeout(timer); lines.close(); resolve(response); }
      });
      proxy.once("exit", () => { clearTimeout(timer); reject(new Error("MCP exited before replying")); });
    });
    proxy.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "trigger", arguments: {
      action: "create", when: "schedule", name: "Watch CI", instructions: "Look at the failed build and tell me what broke.",
      schedule: { type: "interval", every_minutes: 5 }, script: SCRIPT, script_args: { signal },
    } } }) + "\n");
    report("trigger", { result: (await reply).result });
  } finally { await waitForExit(proxy, { signal: "SIGTERM" }); }
  writeFileSync(gate, "finish the setup turn");
  await control(["wait", "--bot", pepper.id, "--timeout", "15"]);
  ui = await mountPreview(fixture, { entry: "/scripts/testing/threads-preview.tsx", route: "/__routine-scripts.html", title: "Isolated Openpals routine scripts" });
  report("ready", { previewUrl: ui.previewUrl, url: fixture.info.url, dataDir: fixture.info.dataDir, logPath: fixture.info.logPath, pepperId: pepper.id, confirm: "Confirm Watch CI's card in Pepper's chat" });

  const confirmed = await until(async () => (await api("GET", "/api/routines")).routines.find((one: any) => one.name === "Watch CI" && one.script), 600);
  const tested = await until(async () => (await api("GET", "/api/routines")).routines.find((one: any) => one.id === confirmed.id && one.scriptTest));
  report("confirm test run", { script: confirmed.script, scriptTest: tested.scriptTest, runs: (await api("GET", "/api/routines")).runs.length, botTurns: botTurns(engineCalls()) });

  const tick = async (label: string, done: (routine: any) => boolean) => {
    const before = engineCalls().length;
    const at = Math.max(Date.now() + 5_000, startedAt + CHECK_BOOT_HOLD_MS + 5_000);
    await api("PATCH", `/api/routines/${confirmed.id}`, { schedule: { type: "interval", everyMinutes: 5, anchorAt: at } });
    const routine = await until(async () => { const one = (await api("GET", "/api/routines")).routines.find((candidate: any) => candidate.id === confirmed.id); return done(one) && one; }, 240);
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    const { runs } = await api("GET", "/api/routines");
    const added = engineCalls().slice(before);
    report(label, { scriptRun: routine.scriptRun, checkTrouble: routine.checkTrouble, runs: runs.map((run: any) => ({ status: run.status, prompt: run.prompt?.slice(-160) })), botTurnsAdded: botTurns(added), helperCallsAdded: added.length - botTurns(added) });
  };
  await tick("quiet tick", (routine) => routine.scriptRun?.outcome === "quiet");
  writeFileSync(signal, "red\n");
  await tick("send tick", (routine) => routine.scriptRun?.outcome === "sent");
  await control(["wait", "--bot", pepper.id, "--timeout", "30"]).catch(() => undefined);
  writeFileSync(signal, "yellow\n");
  await tick("remind tick", (routine) => routine.scriptRun?.outcome === "reminded");
  report("today list", { nudges: (await api("GET", "/api/nudges")).nudges });
  writeFileSync(signal, "green\n");
  await api("PATCH", `/api/routines/${confirmed.id}`, { script: { code: "console.log('reading CI'); throw new Error('CI answered with an unknown format');", args: { signal } } });
  const retested = await until(async () => (await api("GET", "/api/routines")).routines.find((one: any) => one.id === confirmed.id && one.scriptTest));
  report("new code test run", { scriptTest: retested.scriptTest });
  await tick("throwing tick", (routine) => routine.scriptRun?.outcome === "failed");
  appendFileSync(fixture.info.logPath, "\nroutine scripts verified; parked for the renderer\n");
  report("parked", { previewUrl: ui.previewUrl });
  await parkUntilSignal();
} finally {
  await ui?.close();
  await fixture.close();
}
