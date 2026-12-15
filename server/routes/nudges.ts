// GET /api/nudges: today's reminders. POST /api/nudges/<id> {action: "done"}, POST /api/nudges/mute,
// POST /api/nudges/bots/<bot> {on}, POST /api/nudges/plan: plan today's reminders now.
import type { Nudges } from "../nudges.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

const ID = "([\\w-]{1,128})";
const ONE = new RegExp(`^/api/nudges/${ID}$`);
const BOT = new RegExp(`^/api/nudges/bots/${ID}$`);

export function createNudgeRoutes(nudges: Nudges, botExists: (botId: string) => boolean): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/nudges" && !path.startsWith("/api/nudges/")) return PASS;
    if (!ownerOrAdmin(auth)) return json(res, 403, { error: "Only the workspace's owner or an admin sees reminders." });
    if (path === "/api/nudges" && method === "GET") return json(res, 200, nudges.state());
    if (method !== "POST") return PASS;
    if (String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase() !== "application/json") {
      return json(res, 415, { error: "content-type must be application/json" });
    }
    if (path === "/api/nudges/mute") {
      nudges.mute();
      return json(res, 200, nudges.state());
    }
    if (path === "/api/nudges/plan") {
      await nudges.planNow();
      return json(res, 200, nudges.state());
    }
    const bot = path.match(BOT);
    if (bot) {
      const body = await readBody(req, 1024);
      if (typeof body?.on !== "boolean") return json(res, 400, { error: "on must be true or false" });
      if (!botExists(bot[1]!)) return json(res, 404, { error: "No such bot." });
      nudges.setBot(bot[1]!, body.on);
      return json(res, 200, nudges.state());
    }
    const one = path.match(ONE);
    if (!one) return PASS;
    const body = await readBody(req, 1024);
    if (body?.action !== "done") return json(res, 400, { error: "action must be done" });
    if (!nudges.done(one[1]!)) return json(res, 404, { error: "That reminder is gone." });
    return json(res, 200, nudges.state());
  };
}
