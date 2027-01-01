// POST /api/threads/<thread>/messages/<message>/draft with {action: "send" | "save" | "discard", edits?, again?}: the
// person's press on a bot's Gmail draft card. GET …/draft/answers: the email that draft replies to.
import { parseDraftEdits, type EmailDraftAction, type EmailDraftEdits } from "../../shared/email-draft.ts";
import type { CardAnswerer } from "../../shared/wire.ts";
import type { DraftActions } from "../email-draft-cards.ts";
import type { RequestAuth } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface EmailDraftRouteDeps {
  drafts: DraftActions;
  threadVisible(auth: RequestAuth, threadId: string): boolean;
  /** Why this session may not act on a card in this conversation, or null. */
  refusal(auth: RequestAuth, threadId: string): string | null;
  answerer(auth: RequestAuth): CardAnswerer;
  /** Runs the press with its decisions logged as this session's. */
  asActor<T>(auth: RequestAuth, work: () => Promise<T>): Promise<T>;
}

const ACTIONS: ReadonlySet<string> = new Set<EmailDraftAction>(["send", "save", "discard"]);

export function createEmailDraftRoutes(deps: EmailDraftRouteDeps): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    const answers = method === "GET" ? path.match(/^\/api\/threads\/([\w-]+)\/messages\/([\w-]+)\/draft\/answers$/) : null;
    if (answers) {
      const [, threadId, messageId] = answers as unknown as [string, string, string];
      if (!deps.threadVisible(auth, threadId)) return json(res, 404, { error: "That draft is not in this conversation." });
      const refusal = deps.refusal(auth, threadId);
      if (refusal) return json(res, 403, { error: refusal });
      const result = await deps.drafts.answers(threadId, messageId);
      return json(res, result.status, result.body);
    }
    const m = path.match(/^\/api\/threads\/([\w-]+)\/messages\/([\w-]+)\/draft$/);
    if (!m || method !== "POST") return PASS;
    // JSON only, so a form posted from another local page cannot send an email.
    const mediaType = String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase();
    if (mediaType !== "application/json") return json(res, 415, { error: "content-type must be application/json" });
    const [, threadId, messageId] = m as unknown as [string, string, string];
    if (!deps.threadVisible(auth, threadId)) return json(res, 404, { error: "That draft is not in this conversation." });
    const refusal = deps.refusal(auth, threadId);
    if (refusal) return json(res, 403, { error: refusal });
    const body = await readBody(req, 512 * 1024);
    const action = body?.action;
    if (typeof action !== "string" || !ACTIONS.has(action)) return json(res, 400, { error: "action must be send, save or discard" });
    let edits: EmailDraftEdits | undefined;
    if (body.edits !== undefined && action !== "discard") {
      const parsed = parseDraftEdits(body.edits);
      if (!parsed.ok) return json(res, 400, { error: parsed.error });
      edits = parsed.value;
    }
    const result = await deps.asActor(auth, () => deps.drafts.press({
      threadId, messageId, action: action as EmailDraftAction, ...(edits ? { edits } : {}),
      ...(body.again === true ? { again: true } : {}), by: deps.answerer(auth),
    }));
    return json(res, result.status, result.body);
  };
}
