// POST /api/github/pulls: the state of the pull requests a conversation links to.
import { createPullReader } from "../github-pulls.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createGithubPullRoutes(read = createPullReader()): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/github/pulls" || method !== "POST") return PASS;
    // Security: the server's GitHub account may see private repositories that a member may not.
    if (!ownerOrAdmin(auth)) return json(res, 403, { error: "Only the owner or an admin can read pull requests through this server's GitHub account." });
    const body = await readBody(req);
    if (!Array.isArray(body?.pulls) || body.pulls.some((one: unknown) => typeof one !== "string")) return json(res, 400, { error: "pulls must be a list of owner/repo/number" });
    return json(res, 200, { pulls: await read(body.pulls) });
  };
}
