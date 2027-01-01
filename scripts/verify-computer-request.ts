// A bot asks for the computer the person is on: the real app and server, and the real lending client standing in for the
// desktop. macOS's permissions are played: opening a pane gives that permission two seconds later.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createComputerSharing, parseLendLink } from "../electron/computer-sharing.mjs";
import { launchVerificationServer, runControlOpenpals } from "./control-openpals.ts";
import { FINISHED_FIRST_RUN } from "./testing/control-openpals-ui.ts";
import { fixtureApi, mountPreview, parkUntilSignal, type MountedPreview } from "./testing/preview-fixture.ts";

const scratch = mkdtempSync(join(tmpdir(), "openpals-computer-request-"));
const finishFile = join(scratch, "finish");
const fixture = await launchVerificationServer({ ...process.env, FAKE_CLAUDE_MODE: "slow", FAKE_CLAUDE_SLOW_FINISH_GATE: finishFile });
const dumpFile = join(fixture.info.dataDir, "fake-claude-dump.json");
const api = fixtureApi(fixture.info.url);
const missing = new Set<"accessibility" | "screen">(["accessibility", "screen"]);
const folders: Array<{ id: string; name: string; write: boolean }> = [];
const lender = (name: string, screen: () => Promise<object>) => createComputerSharing({
  file: join(scratch, `${name}-sharing.json`), activityFile: join(scratch, `${name}-activity.json`), fetch, platform: "darwin", computerName: () => name, screen,
});
const sharing = lender("Fixture MacBook", async () => (missing.size === 0 ? { ready: true, lent: true, reason: null, fix: null }
  : { ready: false, lent: true, reason: "permissions", fix: "allow", missing: [...missing] }));
const neighbour = lender("Fixture mini", async () => ({ ready: true, lent: true, reason: null, fix: null }));
const actions: Record<string, (value: any) => unknown> = {
  state: () => {},
  addLink: (link) => sharing.addTarget(parseLendLink(link)!, { serverName: "Fixture" }),
  pauseTarget: (id) => sharing.pauseTarget(id),
  resumeTarget: (id) => sharing.resumeTarget(id),
  openPrivacy: (pane) => { setTimeout(() => { missing.delete(pane); void sharing.readScreen(); }, 2_000); },
  addFolder: () => { folders.push({ id: String(folders.length), name: "Kindle", write: false }); },
};
const body = async (req: IncomingMessage) => { let text = ""; for await (const chunk of req) text += chunk; return text ? JSON.parse(text) : {}; };
const until = async <T>(read: () => T | Promise<T>): Promise<NonNullable<T>> => {
  for (let tries = 0; tries < 200; tries++) { const value = await read(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 50)); }
  throw new Error("the fixture turn did not get there");
};
let ui: MountedPreview | undefined;
try {
  await api("PATCH", "/api/config", { language: process.env.OPENPALS_VERIFY_LANGUAGE ?? "es", onboarding: FINISHED_FIRST_RUN });
  const { bot } = await runControlOpenpals(["new-bot", "--name", "Luna", "--url", fixture.info.url]) as { bot: { id: string; threadId: string } };
  const { code } = await api("POST", "/api/auth/pairing", { scopes: ["lend"], label: "Fixture mini" });
  await neighbour.addTarget({ origin: fixture.info.url, code }, { serverName: "Fixture" });
  ui = await mountPreview(fixture, {
    entry: "/scripts/testing/computer-request.tsx", route: "/", title: "Isolated computer request", logLevel: "warn",
    extraRoutes: [{
      path: /^\/__fixture\/lending\/(\w+)$/, method: "POST",
      async handler(req, res, match) {
        res.setHeader("content-type", "application/json");
        try {
          const action = actions[match![1]!];
          if (!action) throw new Error(`the fixture does not play ${match![1]}`);
          await action((await body(req)).value);
          res.end(JSON.stringify({ ...sharing.view(), folders, device: "Mac", platform: "darwin", openAtLogin: null, chromeCheck: null, screen: await sharing.readScreen() }));
        } catch (error) { res.writeHead(500).end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) })); }
      },
    }, {
      path: "/__fixture/ask", method: "POST",
      async handler(req, res) {
        const { text, reason, files } = await body(req);
        rmSync(dumpFile, { force: true }); rmSync(finishFile, { force: true });
        await api("POST", `/api/bots/${bot.id}/messages`, { text, threadId: bot.threadId });
        const sent = await until(() => { try { return existsSync(dumpFile) && JSON.parse(readFileSync(dumpFile, "utf8")); } catch { return null; } });
        const asked = await fetch(`${fixture.info.url}/api/internal/computer/select`, { method: "POST",
          headers: { authorization: `Bearer ${sent.mcpConfig.mcpServers.agents.env.OPENPALS_COMMS_TOKEN}`, "content-type": "application/json" },
          body: JSON.stringify({ surface: "person", reason, files }) });
        writeFileSync(finishFile, "finish");
        res.setHeader("content-type", "application/json");
        res.end(await asked.text());
      },
    }],
  });
  console.log(JSON.stringify({ ...fixture.info, previewUrl: ui.previewUrl, botId: bot.id }));
  await parkUntilSignal();
} finally {
  sharing.close();
  neighbour.close();
  await ui?.close();
  await fixture.close();
  rmSync(scratch, { recursive: true, force: true });
}
