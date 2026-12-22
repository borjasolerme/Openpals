// GET /api/automation-ideas: the weekly review's cards. POST /api/automation-ideas/review: review now.
// POST /api/automation-ideas/<id> with {decision: "yes" | "no"}: the person's answer to one card.
import type { AutomationIdeaDecision } from "../../shared/automation-ideas.ts";
import type { AutomationIdeas } from "../automation-ideas.ts";
import { ownerOrAdmin, type RequestAuth } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createAutomationIdeaRoutes(ideas: AutomationIdeas<RequestAuth>): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/automation-ideas" && !path.startsWith("/api/automation-ideas/")) return PASS;
    if (!ownerOrAdmin(auth)) return json(res, 403, { error: "Only the workspace's owner or an admin reviews automation ideas." });
    if (path === "/api/automation-ideas" && method === "GET") return json(res, 200, ideas.state());
    if (method === "POST" && String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase() !== "application/json") {
      return json(res, 415, { error: "content-type must be application/json" });
    }
    if (path === "/api/automation-ideas/review" && method === "POST") {
      void ideas.review().catch(() => {});
      return json(res, 202, ideas.state());
    }
    const m = path.match(/^\/api\/automation-ideas\/([\w-]{1,64})$/);
    if (!m || method !== "POST") return PASS;
    const body = await readBody(req, 4 * 1024);
    const decision = body?.decision;
    if (decision !== "yes" && decision !== "no") return json(res, 400, { error: "decision must be yes or no" });
    const result = await ideas.decide(m[1]!, decision as AutomationIdeaDecision, auth);
    return result.ok ? json(res, 200, ideas.state()) : json(res, result.status, { error: result.error });
  };
}
