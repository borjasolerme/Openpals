import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, expect, it } from "vitest";
import { runControlOpenpals } from "../control-openpals.ts";
import { waitForExit } from "../../server/testing/cleanup.ts";

let child: ChildProcess | undefined;
afterAll(() => waitForExit(child, { signal: "SIGINT", graceMs: 30_000 }));

(process.env.OPENPALS_UI_E2E === "1" ? it : it.skip)("Run now shows pending, its exact result, and retryable request errors", async () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  let output = "";
  child = spawn(process.execPath, ["--experimental-strip-types", "scripts/control-openpals.ts", "ui", "launch"], { cwd: root, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout!.on("data", chunk => { output += chunk; });
  let fixture: { ui: string; url: string; botId: string };
  await expect.poll(() => {
    try { fixture = JSON.parse(output); return Boolean(fixture.ui); } catch { return false; }
  }, { timeout: 120_000 }).toBe(true);
  const ui = (verb: string, ...args: string[]) => runControlOpenpals(["ui", verb, "--ui", fixture.ui, ...args]) as Promise<any>;
  const evaluate = async (js: string) => (await ui("eval", "--js", js)).result;
  const click = (name: string) => ui("click", "--name", name);
  const response = await fetch(`${fixture!.url}/api/routines`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Feedback fixture", prompt: "Reply with the fixture response.", botId: fixture!.botId, enabled: false, schedule: { type: "interval", everyMinutes: 60, anchorAt: Date.now() + 3_600_000 } }) });
  expect(response.ok).toBe(true);
  const { routine } = await response.json();
  await click("Automations"); await click("List");
  await expect.poll(() => evaluate(`(() => {
    const row = [...document.querySelectorAll("[data-automation]")].find(item => item.innerText.includes("Feedback fixture"));
    row?.querySelector("button")?.click();
    return Boolean(row);
  })()`)).toBe(true);
  const panel = () => evaluate(`document.querySelector('aside[aria-label="Automation"]')?.innerText ?? ""`) as Promise<string>;
  const results = () => evaluate(`[...document.querySelectorAll('aside[aria-label="Automation"] li')].map(row => row.innerText.replace(/\\s+/g, " "))`) as Promise<string[]>;
  await expect.poll(panel).toContain("Run now");
  expect(await results()).toEqual([]);
  // Delay only this fixture's run POST; two queued clicks must still send once.
  await evaluate(`window.fixtureFetch = window.fetch; window.runPosts = 0; window.fetch = async (...args) => { if (String(args[0]).endsWith('/${routine.id}/run')) { window.runPosts++; await new Promise(resolve => window.releaseRun = resolve); } return window.fixtureFetch(...args); }; const button = [...document.querySelectorAll('aside[aria-label="Automation"] button')].find(b => b.textContent.trim() === 'Run now'); button.click(); button.click();`);
  await expect.poll(panel).toContain("Starting…");
  await expect.poll(() => evaluate('window.runPosts')).toBe(1);
  await evaluate('window.releaseRun()');
  const finished = expect.stringMatching(/✓.*hello from fake claude/);
  await expect.poll(results, { timeout: 30_000 }).toEqual([finished]);
  expect(await panel()).toContain("Run now");
  const { runs } = await fetch(`${fixture!.url}/api/routines`).then(r => r.json());
  expect(runs.filter((run: any) => run.routineId === routine.id)).toHaveLength(1);
  // A run started elsewhere joins the one started here without replacing it.
  const competing = await fetch(`${fixture!.url}/api/routines/${routine.id}/run`, { method: "POST" });
  expect(competing.ok).toBe(true);
  await expect.poll(results, { timeout: 30_000 }).toEqual([finished, finished]);
  // A refused attempt must show its error and add no result.
  await evaluate(`window.fetch = (...args) => String(args[0]).endsWith('/${routine.id}/run') ? Promise.resolve(new Response(JSON.stringify({error:'Fixture run rejected'}), {status:409, headers:{'Content-Type':'application/json'}})) : window.fixtureFetch(...args); true`);
  await click("Run now");
  const alert = () => evaluate(`document.querySelector('aside[aria-label="Automation"] [role=alert]')?.innerText ?? ""`);
  await expect.poll(alert).toContain("Fixture run rejected");
  expect(await results()).toEqual([finished, finished]);
  await evaluate('window.fetch = window.fixtureFetch; true');
  await click("Run now");
  await expect.poll(results, { timeout: 30_000 }).toEqual([finished, finished, finished]);
  expect(await alert()).toBe("");
  if (process.env.OPENPALS_RUN_FEEDBACK_SCREENSHOT) await ui("screenshot", "--out", process.env.OPENPALS_RUN_FEEDBACK_SCREENSHOT);
}, 180_000);
