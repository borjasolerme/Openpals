import { join } from "node:path";
import type { AutomationIdea, AutomationIdeasState } from "../../shared/automation-ideas.ts";
import type { Notification } from "../../shared/notification.ts";
import { type CheckIdea, createAutomationIdeas, type IdeaBot, type IdeaRoutine } from "../automation-ideas.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { RoutineRequestService } from "../routine-requests.ts";
import type { RoutineManager } from "../routines.ts";
import { createAutomationIdeaRoutes } from "../routes/automation-ideas.ts";
import { serverLine } from "../server-lines.ts";
import type { SideJobs } from "../side-jobs.ts";
import type { Store } from "../store.ts";
import { botConversation, oneLine } from "./bot-conversation.ts";

export interface AutomationIdeasHostDeps {
  store: Store;
  dataDir: string;
  enabled: () => boolean;
  routines: () => RoutineManager | null;
  routineRequests: () => RoutineRequestService;
  sideJobs: SideJobs;
  busy: (botId: string) => boolean;
  /** Sends the bot a message as the person who said yes. */
  sendAs: (auth: RequestAuth, message: { botId: string; threadId: string; text: string; sendId: string }) => Promise<void>;
  language: (threadId: string) => string | undefined;
  broadcast: (payload: Record<string, unknown>, options: { adminOnly?: boolean }) => void;
  notify: (notification: Notification) => void;
}

const REPORT_CHARS = 240;

export function createAutomationIdeasHost(deps: AutomationIdeasHostDeps) {
  const { store } = deps;
  const bots = (): IdeaBot[] => store.bots.map((bot) => ({ id: bot.id, name: bot.name, threadId: bot.threadId }));
  const routinesOf = (botId: string, since = Date.now() - 7 * 24 * 60 * 60_000): IdeaRoutine[] => {
    const manager = deps.routines();
    if (!manager) return [];
    const runs = manager.listRuns(since);
    return manager.listRoutines()
      .filter((routine) => routine.botId === botId && routine.target === "bot")
      .map((routine) => ({
        id: routine.id,
        name: routine.name,
        instructions: routine.prompt,
        schedule: routine.schedule,
        enabled: routine.enabled,
        updatedAt: routine.updatedAt,
        hasCheck: Boolean(routine.script ?? routine.checks),
        runs: runs.filter((run) => run.routineId === routine.id && run.finishedAt).slice(-20).map((run) => ({
          at: run.finishedAt ?? run.scheduledFor,
          status: run.status,
          ...(run.error ? { note: oneLine(run.error, REPORT_CHARS) } : run.output ? { note: oneLine(run.output, REPORT_CHARS) } : {}),
        })),
      }));
  };

  const needChecks = (): CheckIdea[] => (deps.routines()?.listRoutines() ?? []).flatMap((routine) => {
    const bot = store.bot(routine.botId);
    if (!bot || !routine.enabled || !routine.idleRuns) return [];
    const language = deps.language(bot.threadId), { quiet, total } = routine.idleRuns, name = routine.name;
    return [{
      botId: bot.id, routineId: routine.id,
      title: serverLine(language, "server.automationIdeas.checkTitle", { name }),
      why: serverLine(language, "server.automationIdeas.checkWhy", { quiet, total }),
      meta: serverLine(language, "server.automationIdeas.checkMeta"),
      request: serverLine(language, "server.automationIdeas.checkRequest", { name, quiet, total }),
    }];
  });

  const ideas = createAutomationIdeas<RequestAuth>({
    file: join(deps.dataDir, "automation-ideas.json"),
    enabled: deps.enabled,
    bots,
    conversation: (botId, since) => botConversation(store, botId, since),
    routines: (botId) => routinesOf(botId),
    manager: deps.routines,
    engine: (botId) => deps.sideJobs.text("automation-ideas", botId),
    busy: deps.busy,
    needChecks,
    ask: (auth, { ideaId, ...message }) => deps.sendAs(auth, { ...message, sendId: `idea-${ideaId}` }),
    submit: async (botId, threadId, proposal) => {
      await deps.routineRequests().submit({ botId, threadId, proposal });
    },
    announce: (found: AutomationIdea[]) => {
      const bot = store.bot(found[0]!.botId);
      if (!bot) return;
      const language = deps.language(bot.threadId);
      deps.notify({
        kind: "ideas",
        botId: bot.id,
        botName: bot.name,
        threadId: bot.threadId,
        title: serverLine(language, "server.automationIdeas.title"),
        body: found.length === 1
          ? serverLine(language, "server.automationIdeas.bodyOne")
          : serverLine(language, "server.automationIdeas.bodyMany", { count: found.length }),
      });
    },
    changed: (state: AutomationIdeasState) => deps.broadcast({ kind: "automation-ideas", state }, { adminOnly: true }),
    log: (line) => console.log(line),
  });

  return { ideas, routes: createAutomationIdeaRoutes(ideas) };
}
