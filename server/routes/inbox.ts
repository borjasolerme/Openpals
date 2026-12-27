// GET /api/inbox: what rests on this person and what is new, one row per conversation. POST /api/inbox/<id>/done takes one out.
import type { InboxItem, InboxState } from "../../shared/inbox.ts";
import type { NotificationLogEntry } from "../../shared/notification.ts";
import { inboxItems } from "../inbox.ts";
import { attentionLater } from "../message-db.ts";
import { inboxDone, markInboxDone, messageBehind, recentNotificationLog } from "../notification-log.ts";
import type { RequestAuth } from "../request-auth.ts";
import { needsYouNow, type TodaySources } from "../today.ts";
import { readThreadNotifications, visibleNotifications, type ShownThreads } from "./notifications.ts";
import { PASS, type RouteHandler } from "./table.ts";
import { todayViewer, type TodayRouteDeps } from "./today.ts";

const DONE = /^\/api\/inbox\/([\w:.-]{1,256})\/done$/;

interface Resting { threadId: string; activity?: string; archivedAt?: number | null }
type InboxBot = TodaySources["bots"][number] & Resting & { name: string; tasks?: readonly Resting[] };
export interface InboxRouteDeps extends Pick<TodayRouteDeps, "visibleFor"> {
  sources: () => Omit<TodaySources, "bots" | "groups"> & { bots: readonly InboxBot[]; groups: ReadonlyArray<TodaySources["groups"][number] & { name: string }> };
  shown: ShownThreads;
  broadcast: (payload: Record<string, unknown>) => void;
}

const rests = (conversation: Resting) => conversation.activity === "waiting-on-you" && !conversation.archivedAt;

export function createInboxRoutes(deps: InboxRouteDeps): RouteHandler {
  const itemsFor = async (auth: RequestAuth): Promise<InboxItem[]> => {
    const viewer = todayViewer(deps.visibleFor(auth), auth);
    const needs = await needsYouNow(deps.sources(), viewer);
    const asked = needs.flatMap((need) => need.kind === "question" && need.threadId ? [{ threadId: need.threadId, at: need.at }] : []);
    const answered = new Set(await attentionLater.answered(asked));
    const sources = deps.sources();
    const seen = deps.shown(auth);
    const log: NotificationLogEntry[] = visibleNotifications(auth, recentNotificationLog(), deps.shown);
    const rooms = new Map(sources.groups.flatMap((group) => [group, ...(group.tasks ?? [])].map(({ threadId }) => [threadId, group.name])));
    const names = new Map(sources.bots.map((bot) => [bot.id, bot.name]));
    return inboxItems({
      needs, log, messageBehind,
      waiting: sources.bots.flatMap((bot) => [bot, ...(bot.tasks ?? [])].filter((one) => rests(one) && seen(one.threadId)).map(({ threadId }) => ({ botId: bot.id, threadId }))),
      done: inboxDone(),
      botName: (botId) => names.get(botId),
      roomName: (threadId) => rooms.get(threadId),
      answered: (threadId) => answered.has(threadId),
    });
  };
  return async ({ res, path, method, auth, json }) => {
    if (path === "/api/inbox" && method === "GET") return json(res, 200, { items: await itemsFor(auth) } satisfies InboxState);
    const id = method === "POST" ? path.match(DONE)?.[1] : undefined;
    if (!id) return PASS;
    const item = (await itemsFor(auth)).find((candidate) => candidate.id === id);
    if (!item) return json(res, 404, { error: "That is no longer in the inbox." });
    markInboxDone(item.id);
    readThreadNotifications(item.threadId, deps.broadcast, auth);
    return json(res, 200, { items: await itemsFor(auth) } satisfies InboxState);
  };
}
