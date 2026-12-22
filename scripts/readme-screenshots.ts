// Takes the README's pictures (docs/assets/screenshots) from the built app and a disposable fake-engine home filled
// with sample bots.
//   pnpm build && node --experimental-strip-types scripts/readme-screenshots.ts [output folder]
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { launchVerificationServer, runControlOpenpals } from "./control-openpals.ts";
import { launchChrome, type Page } from "./testing/bench-desktop-page.ts";
import { ensureUiBrowser, FINISHED_FIRST_RUN } from "./testing/control-openpals-ui.ts";
import { fixtureApi, mountPreview, REPO_ROOT, type MountedPreview } from "./testing/preview-fixture.ts";

const out = resolve(process.argv[2] ?? join(REPO_ROOT, "docs/assets/screenshots"));
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6], WORKDAYS = [1, 2, 3, 4, 5];

const VENUES = [
  ["Venue", "Town", "From airport", "Rooms", "Meeting room", "Price per night", "Notes"],
  ["Quinta do Vale", "Sintra", "35 min", 18, "40 seats", 165, "Garden, own kitchen, quiet"],
  ["Casa da Ribeira", "Cascais", "40 min", 22, "35 seats", 190, "Walk to the beach and train"],
  ["Monte Alto", "Arrábida", "50 min", 16, "30 seats", 140, "Hiking trails, needs a coach"],
];
const COSTS = [["Venue", "Two nights", "Meals", "Total"], ["Quinta do Vale", 5940, 1800, 7740], ["Casa da Ribeira", 8360, 2100, 10460], ["Monte Alto", 4480, 2100, 6580]];

interface SampleBot { name: string; color: string; mascotBody: string; ask: string; reply: (files: { venues: string }) => string }
/** Last first: each finished chat goes to the top of the list. */
const BOTS: SampleBot[] = [
  { name: "Designer", color: "coral", mascotBody: "nebula", ask: "Can you try three palettes for the launch page?", reply: () => "Three palettes are ready in the shared folder. The second one keeps the logo readable in dark mode." },
  { name: "Travel", color: "teal", mascotBody: "moon", ask: "How do I get to Sintra by nine?", reply: () => "The 08:05 from Oriente gets you to Sintra at 08:52. I saved the ticket to your calendar." },
  { name: "Inbox", color: "green", mascotBody: "asteroid", ask: "Anything urgent today?", reply: () => "Two things need you today: Maya's budget question and the office lease. The rest is filed." },
  { name: "Developer", color: "purple", mascotBody: "rocket", ask: "The signup test is failing on main. Can you take a look?", reply: () => "Fixed. The test waited for a button that was renamed to **Create account**. I updated the selector, ran the suite twice, and pushed the change to `fix/signup-test`." },
  { name: "Writer", color: "pink", mascotBody: "comet", ask: "Draft the launch post.", reply: () => "Here's a first draft. It's 240 words, in the same tone as the last newsletter." },
  { name: "Researcher", color: "orange", mascotBody: "ringed", ask: "Find three venues for a 30-person team offsite near Lisbon in March.", reply: ({ venues }) => [
    "Here are three that fit 30 people and have a meeting room:",
    "| Venue | Town | From the airport | Rooms | Per night |\n|---|---|---|---:|---|\n| **Quinta do Vale** | Sintra | 35 min | 18 | €165 |\n| Casa da Ribeira | Cascais | 40 min | 22 | €190 |\n| Monte Alto | Arrábida | 50 min | 16 | €140 |",
    "Quinta do Vale is my pick: it's the closest to the airport and the only one with a private kitchen for the team dinner. Costs for two nights are on the second sheet.",
    `[offsite-venues.xlsx](${venues})`,
  ].join("\n\n") },
  { name: "Planner", color: "blue", mascotBody: "star", ask: "Morning! What do I need to know before my 10:00?", reply: () => [
    "Here's your morning brief.",
    "**Today**\n\n- **10:00 Product review** with design. The new onboarding is first on the agenda.\n- **13:30 Hiring sync.** Two candidates made it to the final round.\n- **16:00** was free, so I held it for focus time.",
    "**Needs you**\n\n- Maya wants sign-off on the Q4 budget by Friday. I drafted a reply for you to check.\n- The office lease renews on the 18th. Inbox flagged it this morning.",
    "**Handled**\n\n- Filed 31 newsletters and receipts.\n- Researcher shortlisted three offsite venues. The comparison is in its chat.",
  ].join("\n\n") },
];

const routines = [
  { bot: "Developer", name: "Nightly test run", prompt: "Run the full test suite on main and tell me only if something fails.", schedule: { type: "daily", time: "02:00", weekdays: EVERY_DAY } },
  { bot: "Travel", name: "Trip check-in", prompt: "Check me in for any flight leaving tomorrow and send the boarding pass.", schedule: { type: "daily", time: "18:00", weekdays: EVERY_DAY } },
  { bot: "Planner", name: "Morning brief", prompt: "Check my calendar and inbox and send one short brief.", schedule: { type: "daily", time: "08:00", weekdays: WORKDAYS } },
  { bot: "Designer", name: "Design review notes", prompt: "Collect this week's design feedback into one page for the team.", schedule: { type: "daily", time: "10:00", weekdays: [1] } },
  { bot: "Inbox", name: "Tidy the inbox", prompt: "File newsletters and receipts and tell me what still needs an answer.", schedule: { type: "daily", time: "17:30", weekdays: WORKDAYS } },
  { bot: "Researcher", name: "Weekly research digest", prompt: "Send me the five most useful articles published this week.", schedule: { type: "daily", time: "16:00", weekdays: [5] } },
  { bot: "Developer", name: "Review new pull requests", prompt: "Review the pull request and post a short summary with anything that looks wrong.", enabled: false,
    schedule: { type: "app_event", toolkit: "github", trigger: "GITHUB_PULL_REQUEST_EVENT", eventName: "Pull request event" } },
];

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const seconds = (count: number) => count * 1000;

async function size(page: Page, { width, height }: { width: number; height: number }, mobile = false) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile });
}
async function ready(page: Page, condition: string) {
  if (await page.waitFor(condition, seconds(20))) return;
  save("not-shown", await picture(page));
  throw new Error(`The page never showed: ${condition} (see not-shown.png)`);
}
async function press(page: Page, selector: string, text = "") {
  const at = `(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find((each) => each.getClientRects().length && each.textContent.includes(${JSON.stringify(text)}));
    node?.scrollIntoView({ block: "nearest" });
    const box = node?.getBoundingClientRect();
    const point = box && { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    return point && node.contains(document.elementFromPoint(point.x, point.y)) ? point : null;
  })()`;
  await ready(page, `${at} !== null`);
  await pause(400);
  await ready(page, `${at} !== null`);
  const point = await page.evaluate<{ x: number; y: number }>(at);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
    await page.send("Input.dispatchMouseEvent", { type, ...point, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) });
  }
}
async function picture(page: Page): Promise<Buffer> {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1370, y: 720 });
  await page.evaluate("document.fonts.ready.then(() => true)");
  await pause(1500);
  return Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data as string, "base64");
}
const save = (name: string, png: Buffer) => writeFileSync(join(out, `${name}.png`), png);

const fixture = await launchVerificationServer({}, undefined, undefined, undefined, undefined, [], undefined, resolve(process.env.OPENPALS_BUILD ?? join(REPO_ROOT, "dist")));
const tools = await ensureUiBrowser();
if (!tools.chrome) throw new Error("No Chrome for Testing to take the pictures with");
let ui: MountedPreview | undefined;
const chrome = await launchChrome(tools.chrome);
try {
  const { url, dataDir } = fixture.info;
  const api = fixtureApi(url, { headers: { origin: url } });
  mkdirSync(out, { recursive: true });
  const folder = join(dataDir, "files");
  mkdirSync(folder, { recursive: true });
  const xlsx = createRequire(import.meta.url)("xlsx") as typeof import("xlsx");
  const book = xlsx.utils.book_new();
  for (const [name, rows] of [["Shortlist", VENUES], ["Costs (EUR)", COSTS]] as const) {
    const sheet = xlsx.utils.aoa_to_sheet(rows as unknown[][]);
    sheet["!cols"] = rows[0]!.map((_, column) => ({ wch: Math.max(...rows.map((row) => String(row[column] ?? "").length)) + 5 }));
    xlsx.utils.book_append_sheet(book, sheet, name);
  }
  const venues = join(folder, "offsite-venues.xlsx");
  writeFileSync(venues, xlsx.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer);

  await api("PATCH", "/api/config", { language: "en", onboarding: FINISHED_FIRST_RUN });
  await api("PATCH", "/api/instances/claude", { displayName: "Claude" });
  for (const { id } of (await api("GET", "/api/bots?messages=0")).bots) await api("DELETE", `/api/bots/${id}`);
  const ids: Record<string, string> = {};
  for (const sample of BOTS) {
    const { bot } = await api("POST", "/api/bots", { name: sample.name });
    ids[sample.name] = bot.id;
    await api("PATCH", `/api/bots/${bot.id}`, { color: sample.color, mascotBody: sample.mascotBody, cwd: folder });
    const cli = join(dataDir, `${sample.name}.mjs`);
    writeFileSync(cli, [
      "#!/usr/bin/env node",
      `process.env.FAKE_CLAUDE_REPLIES = ${JSON.stringify(JSON.stringify([sample.reply({ venues: pathToFileURL(venues).href })]))};`,
      `process.env.FAKE_CLAUDE_TOOL_CALLS = "[]";`,
      `await import(${JSON.stringify(pathToFileURL(join(REPO_ROOT, "server/testing/fake-claude-cli.ts")).href)});`,
    ].join("\n"), { mode: 0o700 });
    await api("PATCH", "/api/instances/claude", { cli });
    await runControlOpenpals(["run", "--bot", bot.id, "--text", sample.ask, "--wait", "turn", "--url", url]);
    await api("POST", `/api/bots/${bot.id}/read`, {});
  }
  for (const { bot, ...routine } of routines) await api("POST", "/api/routines", { enabled: true, ...routine, botId: ids[bot] });
  await api("POST", "/api/webhooks", { name: "New signup", prompt: "Look up the new customer and draft a welcome email for me to check.", botId: ids.Inbox });

  const open = async (scheme: "light" | "dark", viewport: typeof WIDE, mobile = false) => {
    const page = await chrome.newPage({ storage: {} }, viewport.width, viewport.height);
    await size(page, viewport, mobile);
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: "reduce" }] });
    await page.send("Page.navigate", { url });
    await ready(page, `document.querySelector('[data-sidebar-bot-row="${ids.Planner}"]')`);
    await pause(1500);
    if (await page.waitFor(`document.querySelector("[role=dialog]")`, seconds(3))) await press(page, "[role=dialog] button[aria-label=Close]");
    await pause(500);
    return page;
  };
  const chat = async (page: Page, name: string) => {
    await press(page, `[data-sidebar-bot-row="${ids[name]}"]`);
    await ready(page, `document.querySelector("[data-composer-input]")?.outerHTML.includes(${JSON.stringify(name)})`);
  };

  const page = await open("light", WIDE);
  await chat(page, "Researcher");
  save("bots", await picture(page));
  await press(page, "[data-mid] button[aria-label*='offsite-venues.xlsx']");
  await ready(page, `document.body.innerText.includes("Hiking trails")`);
  save("file-viewer", await picture(page));
  await chat(page, "Developer");
  await press(page, "button[aria-haspopup]", "Claude Sonnet");
  save("model-picker", await picture(page));
  const skin = await page.evaluate<string>("document.documentElement.dataset.skin");
  await page.close();

  const automations = await open("light", WIDE);
  await press(automations, "[data-sidebar-account]");
  await press(automations, "[role=menuitem]", "Automations");
  await ready(automations, `document.body.innerText.includes("Nightly test run")`);
  save("automations", await picture(automations));
  await automations.close();

  const apps = await open("light", WIDE);
  await press(apps, "button", "Connect apps");
  await ready(apps, `document.body.innerText.includes("Google Calendar")`);
  save("connect-apps", await picture(apps));
  await apps.close();

  // The packaged app has no gallery of the first run's screens: this one comes from the development page.
  ui = await mountPreview(fixture, { entry: "/src/onboarding-preview.tsx", route: "/__first-run.html", title: "Openpals", logLevel: "error" });
  const first = await chrome.newPage({ storage: {} }, WIDE.width, WIDE.height);
  await size(first, { width: 1600, height: 1100 });
  await first.send("Page.navigate", { url: `${ui.previewUrl}?desktop=1&skin=${skin}&reduced=1&w=1440&h=900` });
  await press(first, "button", "Add a server");
  await press(first, "button", "Need a pairing link?");
  const stage = await first.evaluate<{ x: number; y: number }>(`(() => { const box = document.querySelector("div.relative.overflow-hidden.rounded-xl").getBoundingClientRect(); return { x: box.x, y: box.y }; })()`);
  await first.evaluate(`(() => { const box = document.querySelector("div.relative.overflow-hidden.rounded-xl"); box.style.borderRadius = "0"; box.style.borderColor = "transparent"; })()`);
  await pause(900);
  const shot = await first.send("Page.captureScreenshot", { format: "png", clip: { ...stage, ...WIDE, scale: 1 } });
  save("where-bots-live", Buffer.from(shot.data as string, "base64"));
  await first.close();

  const phone = await open("dark", PHONE, true);
  await phone.evaluate(`document.querySelector("button[aria-label='Open bot list']").click()`);
  const list = await picture(phone);
  await chat(phone, "Planner");
  const talk = await picture(phone);
  const screen = (png: Buffer) => `<img src="data:image/png;base64,${png.toString("base64")}">`;
  await size(phone, WIDE);
  await phone.send("Page.navigate", { url: "about:blank" });
  await phone.evaluate(`document.write(${JSON.stringify(`<style>body{margin:0;height:900px;display:flex;gap:60px;align-items:center;justify-content:center;background:#f4f4f4}img{height:820px;border-radius:44px;box-shadow:0 24px 60px #0003}</style>${screen(list)}${screen(talk)}`)})`);
  save("phone", await picture(phone));
  console.log(`Seven pictures in ${out}`);
} finally {
  await chrome.close();
  await ui?.close();
  await fixture.close();
}
