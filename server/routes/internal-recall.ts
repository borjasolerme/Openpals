import type { AppConfig } from "../config.ts";
import type { DirectApply } from "../direct-apply.ts";
import type { GroupRecord, Store } from "../store.ts";
import type { SkillListing, StagedSkillAction, StagedSkillWrite } from "../skills.ts";
import type { SkillRequestCardData } from "../../shared/skill-request.ts";
import type { TeamMemory } from "../team-memory.ts";
import type { createSkillsLibraryHost } from "../host/skills-library.ts";
import type { BotRecord } from "../store.ts";
import { DATA_DIR, skillAuthoringEnabled } from "../config.ts";
import { appendDecision } from "../decision-log.ts";
import { claimRecallCrossings, recallCrossingLabel } from "../recall-disclosure.ts";
import { learnSource } from "../skill-learn.ts";
import { listStagedSkillWrites, rejectStagedSkillWrite, stageSkillRenameOrDelete, stageSkillWrite } from "../skills.ts";
import { parseSince, parseUntil } from "../recent-work.ts";
import { parseSkillManageReferences, skillCardAnswer } from "../skill-request-card.ts";
import { readMessageText, recallMessages, recentMessages } from "../message-db.ts";
import { roomSkillsRefusal } from "../agents-turn.ts";
import { searchMemoryFiles } from "../workspace.ts";
import { PASS } from "./table.ts";
import type { InternalRouteHandler } from "./internal.ts";

const SESSION_READ_MAX_CHARS = 8_000;
const SKILL_MANAGE_ACTIONS = ["create", "update", "rename", "delete"] as const;

export interface InternalRecallRouteDeps {
  appendSkillRequestCard(args: { botId: string; threadId: string; applied?: boolean | undefined; previous?: { preview: string; source: string; enabled?: boolean | undefined; references?: { path: string; content: string; }[] | undefined; } | undefined; staged: { id: string; action: StagedSkillAction; name: string; fromName?: string | undefined; gist: string; source: string; files: { path: string; content: string; }[]; sha256: string; referencesSha256?: string | undefined; warnings: string[]; }; } & Pick<SkillRequestCardData, "shared">): { requestId: string; summary: string; };
  appliesDirectly(botId: string, threadId: string): DirectApply | null;
  applyOwnStagedSkill(from: BotRecord, threadId: string, staged: StagedSkillWrite, direct: DirectApply): ({ result: SkillListing; settlementPending?: true | undefined; message?: string | undefined; } | { error: string; }) & { shared?: string | undefined; shareError?: string | undefined; };
  cfg: AppConfig;
  connectorThread(botId: string, threadId: string): { bot: BotRecord; group: undefined; } | { bot: BotRecord; group: GroupRecord; } | null;
  listBotSkills(bot: BotRecord, threadId?: string): SkillListing[];
  recallThreads(from: BotRecord): { roomByThread: Map<string, GroupRecord>; ownThreads: string[]; };
  skillProposalPersistence(botId: string, threadId: string, opensCard?: boolean): { ok: false; status: number; error: string; } | { ok: true; status?: undefined; error?: undefined; };
  skillsHost: Pick<ReturnType<typeof createSkillsLibraryHost>, "harnessListing" | "editable" | "harnessUpdate">;
  stagedSkillListing(staged: StagedSkillWrite): { id: string; action: StagedSkillAction; name: string; gist: string; source: string; sha256: string; referencesSha256?: string | undefined; warnings: string[]; skippedFiles: string[]; createdAt: string; };
  store: Store;
  teamMemory: TeamMemory;
  threadLanguage(threadId: string): string | undefined;
}

export function createInternalRecallRoutes(deps: InternalRecallRouteDeps): InternalRouteHandler {
  const {
    appendSkillRequestCard, appliesDirectly, applyOwnStagedSkill, cfg, connectorThread, listBotSkills, recallThreads,
    skillProposalPersistence, skillsHost, stagedSkillListing, store, teamMemory, threadLanguage,
  } = deps;
  return async ({ res, url, path, method, json }, { internalCapability, internalSender, readInternalBody }) => {
    // session_search searches the calling bot's own threads only: search across bots would be an isolation change.
    const discloseRecall = (bot: BotRecord, roomThreadId: string, sourceThreadIds: readonly string[]): void => {
      const crossing = claimRecallCrossings(roomThreadId, sourceThreadIds);
      if (!crossing.count) return;
      store.appendMessage(roomThreadId, {
        role: "bot",
        kind: "activity",
        from: { botId: bot.id, name: bot.name, color: bot.color },
        tool: { name: recallCrossingLabel(bot.name, crossing.count, threadLanguage(roomThreadId)), ok: true },
      });
    };
    if (method === "GET" && path === "/api/internal/session-search") {
      const fromBotId = String(url.searchParams.get("fromBotId") ?? "");
      const from = store.bot(fromBotId);
      if (!from) return json(res, 403, { error: "unknown sender" });
      const fromThreadId = internalCapability.threadId;
      if (!connectorThread(from.id, fromThreadId)) {
        return json(res, 403, { error: "source conversation does not belong to sender" });
      }
      const q = String(url.searchParams.get("q") ?? "").trim();
      const now = Date.now();
      const sinceRaw = url.searchParams.get("since");
      const untilRaw = url.searchParams.get("until");
      const since = sinceRaw ? parseSince(sinceRaw, now) : null;
      const until = untilRaw ? parseUntil(untilRaw, now) : null;
      if (sinceRaw && since === null) return json(res, 400, { error: "since must be a date, or a span like 30m, 24h, 3d, today, yesterday" });
      if (untilRaw && until === null) return json(res, 400, { error: "until must be a date, or a span like 30m, 24h, 3d, today, yesterday" });
      const threadId = url.searchParams.get("threadId")?.trim() ?? "";
      if (!q && since === null) return json(res, 400, { error: "q or since is required" });
      const range = since !== null || until !== null
        ? { ...(since !== null ? { since } : {}), ...(until !== null ? { until } : {}) }
        : undefined;
      const rawLimit = Number(url.searchParams.get("limit"));
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 25) : 12;
      const scope = url.searchParams.get("scope") ?? "all";
      if (scope !== "all" && scope !== "conversations" && scope !== "memory" && scope !== "team") {
        return json(res, 400, { error: "scope must be all, conversations, memory, or team" });
      }
      const { roomByThread, ownThreads } = recallThreads(from);
      if (threadId && !ownThreads.includes(threadId)) return json(res, 404, { error: "no such conversation among yours" });
      const memoryHits = threadId || scope === "conversations" || scope === "team" || !q || from.memoryEnabled === false ? [] : searchMemoryFiles(from.id, q, limit).slice(0, limit);
      if (!threadId && (scope === "memory" || scope === "team")) {
        const teamMemoryDisabled = scope === "team" && from.memoryEnabled === false;
        return json(res, 200, {
          hits: [],
          memoryHits,
          teamHits: scope === "team" && from.memoryEnabled !== false ? teamMemory.search(q, limit, range) : [],
          ...(teamMemoryDisabled ? { teamMemoryDisabled: true } : {}),
        });
      }
      const searched = threadId ? [threadId] : ownThreads;
      const inRoom = Boolean(store.groupByThread(fromThreadId));
      const found = q ? recallMessages(q, searched, limit, range) : recentMessages(searched, range ?? {}, limit);
      const hits = found.map((hit) => {
        const room = roomByThread.get(hit.threadId);
        return {
          ...hit,
          task: room
            ? (room.tasks ?? []).find((task) => task.threadId === hit.threadId)?.title
            : store.taskByThread(from.id, hit.threadId)?.title,
          ...(room ? { room: room.name } : {}),
          current: hit.threadId === fromThreadId,
          crossed: inRoom && !room && hit.threadId !== fromThreadId,
        };
      });
      if (inRoom) {
        discloseRecall(from, fromThreadId, hits.filter((hit) => hit.crossed).map((hit) => hit.threadId));
      }
      return json(res, 200, { hits, memoryHits, teamHits: threadId || scope === "conversations" || from.memoryEnabled === false ? [] : teamMemory.search(q, limit, range) });
    }
    // Reading one message: an id from another bot's thread reads as missing, not forbidden, so the id space leaks nothing.
    if (method === "GET" && path === "/api/internal/session-read") {
      const fromBotId = String(url.searchParams.get("fromBotId") ?? "");
      const from = store.bot(fromBotId);
      if (!from) return json(res, 403, { error: "unknown sender" });
      const fromThreadId = internalCapability.threadId;
      if (!connectorThread(from.id, fromThreadId)) {
        return json(res, 403, { error: "source conversation does not belong to sender" });
      }
      const threadId = String(url.searchParams.get("threadId") ?? "").trim();
      const messageId = String(url.searchParams.get("messageId") ?? "").trim();
      if (!threadId || !messageId) return json(res, 400, { error: "threadId and messageId are required" });
      const recall = recallThreads(from);
      const own = recall.ownThreads.includes(threadId);
      const message = own ? readMessageText(threadId, messageId) : null;
      if (!message) return json(res, 404, { error: "no such message in your conversations" });
      const readInRoom = Boolean(store.groupByThread(fromThreadId));
      const readCrossed = readInRoom && threadId !== fromThreadId && !recall.roomByThread.has(threadId);
      if (readCrossed) discloseRecall(from, fromThreadId, [threadId]);
      return json(res, 200, {
        ...message,
        crossed: readCrossed,
        text: message.text.length > SESSION_READ_MAX_CHARS ? `${message.text.slice(0, SESSION_READ_MAX_CHARS)}…` : message.text,
        task: store.taskByThread(from.id, threadId)?.title,
      });
    }
    if (method === "GET" && path === "/api/internal/skills") {
      if (!skillAuthoringEnabled(cfg)) return json(res, 403, { error: "skill authoring is not enabled in Settings" });
      if (!internalCapability.skillAuthoring) return json(res, 403, { error: store.groupByThread(internalCapability.threadId) ? roomSkillsRefusal(Boolean(internalCapability.roomHandoffId)) : "skill authoring is not enabled for this turn" });
      const from = internalSender;
      const fromThreadId = internalCapability.threadId;
      if (!connectorThread(from.id, fromThreadId)) {
        return json(res, 403, { error: "source conversation does not belong to sender" });
      }
      return json(res, 200, {
        skills: skillsHost.harnessListing(from.id, listBotSkills(from)),
        staged: listStagedSkillWrites(from.id).map(stagedSkillListing),
      });
    }
    if (method === "POST" && path === "/api/internal/skills/stage") {
      if (!skillAuthoringEnabled(cfg)) return json(res, 403, { error: "skill authoring is not enabled in Settings" });
      if (!internalCapability.skillAuthoring) return json(res, 403, { error: store.groupByThread(internalCapability.threadId) ? roomSkillsRefusal(Boolean(internalCapability.roomHandoffId)) : "skill authoring is not enabled for this turn" });
      const body = await readInternalBody();
      const from = internalSender;
      const fromThreadId = internalCapability.threadId;
      if (!connectorThread(from.id, fromThreadId)) {
        return json(res, 403, { error: "source conversation does not belong to sender" });
      }
      const direct = appliesDirectly(from.id, fromThreadId);
      const persistence = skillProposalPersistence(from.id, fromThreadId, !direct);
      if (!persistence.ok) return json(res, persistence.status, { error: persistence.error });
      const settleStaged = (staged: StagedSkillWrite) => {
        if (direct) {
          const applied = applyOwnStagedSkill(from, fromThreadId, staged, direct);
          if ("error" in applied) return json(res, 422, { state: "failed", error: applied.error });
          return json(res, 201, { state: "applied", stagedId: staged.id, name: staged.name, action: staged.action,
            gist: staged.gist, warnings: staged.warnings, ...applied, summary: `Skill ${staged.name} ${skillCardAnswer(staged.action).done}.` });
        }
        let card: ReturnType<typeof appendSkillRequestCard>;
        try {
          card = appendSkillRequestCard({ botId: from.id, threadId: fromThreadId, staged });
        } catch (error) {
          rejectStagedSkillWrite(from.id, staged.id);
          throw error;
        }
        appendDecision(DATA_DIR, {
          threadId: fromThreadId,
          requestId: card.requestId,
          botId: from.id,
          botName: from.name,
          tool: "stage_skill",
          summary: card.summary,
          decision: "card-shown",
          source: "skill",
        });
        return json(res, 201, {
          state: "pending",
          stagedId: staged.id,
          name: staged.name,
          action: staged.action,
          gist: staged.gist,
          warnings: staged.warnings,
          summary: card.summary,
        });
      };
      const action = SKILL_MANAGE_ACTIONS.find((known) => known === body.action);
      if (!action) return json(res, 400, { error: 'action must be "create", "update", "rename" or "delete"' });
      const targetName = typeof body.skill_name === "string" ? body.skill_name.trim() : "";
      if (action === "rename" || action === "delete") {
        if (!targetName) return json(res, 400, { error: `skill_name is required when action is ${action}` });
        if (skillsHost.editable(from.id, targetName)) {
          return json(res, 400, { error: `"${targetName}" is shared with your team; ask the person to ${action} it on the Skills page.` });
        }
        const newName = typeof body.new_name === "string" ? body.new_name.trim() : "";
        if (action === "rename" && listBotSkills(from).some((skill) => skill.name === newName)) {
          return json(res, 422, { error: `a skill named "${newName}" already exists — choose a different name` });
        }
        const staged = stageSkillRenameOrDelete(from.id, { action, targetName, newName, gist: typeof body.gist === "string" ? body.gist : undefined });
        if ("error" in staged) return json(res, 422, { error: staged.error });
        return settleStaged(staged);
      }
      const skillMd = typeof body.skill_md === "string" ? body.skill_md : "";
      if (!skillMd.trim()) {
        return json(res, 400, { error: 'skill_manage needs skill_md: the full SKILL.md including YAML frontmatter, for example ---\\nname: file-expense\\ndescription: Files an expense in the company portal.\\n---\\n\\n# File expense\\n' });
      }
      const source = typeof body.source === "string" ? body.source.trim() : "";
      if (!source) return json(res, 400, { error: 'source must be a URL, folder, or "conversation"' });
      if (action === "update" && !targetName) {
        return json(res, 400, { error: "skill_name is required when action is update" });
      }
      const references = parseSkillManageReferences(body.references);
      if ("error" in references) return json(res, 400, references);
      if (action === "update" && skillsHost.editable(from.id, targetName)) return references.length ? json(res, 400, { error: "A skill shared through the team library cannot keep reference files yet; put that guidance in SKILL.md." }) : json(res, ...skillsHost.harnessUpdate(from, fromThreadId, targetName, skillMd, body.gist, body.base_revision, direct));
      const staged = stageSkillWrite(from.id, {
        action,
        targetName: targetName || undefined,
        files: [{ path: "SKILL.md", content: skillMd }, ...references],
        gist: typeof body.gist === "string" ? body.gist : undefined,
        source: learnSource(source),
      });
      if ("error" in staged) return json(res, 422, { error: staged.error });
      return settleStaged(staged);
    }
    return PASS;
  };
}
