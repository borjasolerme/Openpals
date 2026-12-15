import { join } from "node:path";
import type { Notification } from "../../shared/notification.ts";
import type { NudgesState } from "../../shared/nudges.ts";
import { readMemoryDoc } from "../memory-store.ts";
import { createNudges } from "../nudges.ts";
import { createNudgeRoutes } from "../routes/nudges.ts";
import type { SideJobs } from "../side-jobs.ts";
import type { Store } from "../store.ts";
import { botConversation } from "./bot-conversation.ts";

export interface NudgesHostDeps {
  store: Store;
  dataDir: string;
  enabled: () => boolean;
  sideJobs: SideJobs;
  busy: (botId: string) => boolean;
  broadcast: (payload: Record<string, unknown>, options: { adminOnly?: boolean }) => void;
  notify: (notification: Notification) => void;
}

export function createNudgesHost(deps: NudgesHostDeps) {
  const { store } = deps;
  const nudges = createNudges({
    file: join(deps.dataDir, "nudges.json"),
    enabled: deps.enabled,
    bots: () => store.bots.map((bot) => ({ id: bot.id, name: bot.name, threadId: bot.threadId })),
    memory: (botId) => {
      try {
        return readMemoryDoc(botId, "MEMORY.md").text;
      } catch {
        return "";
      }
    },
    conversation: (botId, since) => botConversation(store, botId, since),
    engine: (botId) => deps.sideJobs.text("nudges", botId),
    busy: deps.busy,
    deliver: (nudge, bot) => deps.notify({ kind: "nudge", botId: bot.id, botName: bot.name, threadId: nudge.threadId, title: bot.name, body: nudge.text }),
    changed: (state: NudgesState) => deps.broadcast({ kind: "nudges", state }, { adminOnly: true }),
    log: (line) => console.log(line),
  });
  return { nudges, routes: createNudgeRoutes(nudges, (botId) => Boolean(store.bot(botId))) };
}
