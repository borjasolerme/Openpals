import { join } from "node:path";
import type { createRoomSessions } from "./room-sessions.ts";
import * as checkpoints from "../checkpoints.ts";
import { commandReceipt } from "../commands.ts";
import { buildTurnDigest, coverageForDriver, digestPromptLine, renderDigest, toolEvidence } from "../digest.ts";
import { DATA_DIR } from "../config.ts";
import type { Message, Store } from "../store.ts";
import { isContextMessage, recordHanded } from "../delta-context.ts";
import type { MemoryJournalEntry } from "../memory-journal.ts";
import { shellTimeoutHookResult } from "../shell-timeout-hint.ts";
import { spillToolResult } from "../tool-result-spill.ts";
import { redactSecretsInText } from "../redact.ts";
import type { InternalCapability } from "../internal-capability.ts";

const TOOL_RESULTS_DIR = join(DATA_DIR, "tool-results");
const TOOL_RESULT_SPILL_MAX = 512 * 1024;

const DIGESTS_AFTER_COMPACTION = 2;

export interface TurnDigestsDeps {
  liveTurnByThread: Map<string, string>;
  memoryRowsByThread: Map<string, MemoryJournalEntry[]>;
  roomSessions(): ReturnType<typeof createRoomSessions>;
  store: Store;
  turnCheckpoints: Map<string, { botId: string; cwd: string; hash: string; pin: string; }>;
  turnStartedAt: Map<string, number>;
}

export function createTurnDigests(deps: TurnDigestsDeps) {
  const { liveTurnByThread, memoryRowsByThread, store, turnCheckpoints, turnStartedAt } = deps;

  function ingestEngineHook(capability: InternalCapability, body: unknown): { ok: boolean; ignored?: string; context?: string; hookSpecificOutput?: unknown } {
    const event = body && typeof body === "object" ? (body as { event?: unknown; payload?: unknown }) : {};
    const name = typeof event.event === "string" ? event.event : "";
    const payload = event.payload && typeof event.payload === "object" ? (event.payload as Record<string, unknown>) : {};
    const threadId = capability.threadId;
    const chip = (text: string) => store.appendMessage(threadId, { role: "bot", kind: "activity", tool: { name: text, ok: true } });
    if (name === "PreCompact" || (name === "SessionStart" && payload.source === "compact")) deps.roomSessions().distrust(threadId, capability.botId);
    if (name === "PreCompact") {
      const trigger = payload.trigger === "manual" ? "manual" : "auto";
      chip(`context compaction started (${trigger})`);
      return { ok: true };
    }
    if (name === "SessionStart") {
      if (payload.source !== "compact") return { ok: true, ignored: `SessionStart ${String(payload.source ?? "")}` };
      const bot = store.bot(capability.botId);
      const digests = store.activePath(threadId).filter((m) => m.kind === "digest" && m.digest).slice(-DIGESTS_AFTER_COMPACTION);
      chip(`context compacted — re-sent the last ${digests.length} digest${digests.length === 1 ? "" : "s"}`);
      if (!digests.length) return { ok: true };
      const context = digests.map((m) => digestPromptLine(m.digest!, m.from?.name ?? store.bot(m.digest!.botId)?.name ?? bot?.name ?? "the bot")).join("\n");
      return { ok: true, context };
    }
    if (name === "Stop") return { ok: true };
    if (name === "PostToolUseFailure") return shellTimeoutHookResult(payload);
    if (name !== "PostToolUse") return { ok: true, ignored: name || "unknown" };
    const toolUseId = typeof payload.tool_use_id === "string" ? payload.tool_use_id : "";
    if (!toolUseId) return { ok: true, ignored: "PostToolUse without tool_use_id" };
    if (!Object.hasOwn(payload, "tool_response")) return { ok: true, ignored: "hook did not include a tool response" };
    const response = payload.tool_response;
    const text = typeof response === "string" ? response : JSON.stringify(response ?? null, null, 2);
    const turnId = liveTurnByThread.get(threadId);
    const row = store.activePath(threadId).findLast((m) => m.kind === "activity" && m.turnId === turnId && m.tool?.itemId === toolUseId);
    if (!turnId || !row?.tool) return { ok: true, ignored: "tool not observed in this turn" };
    const key = `${threadId}:${turnId}:${toolUseId}`;
    if (!commandReceipt("hook.ingest", key)) {
      const dir = join(TOOL_RESULTS_DIR, threadId.replace(/[^\w.-]/g, "_"));
      const redacted = redactSecretsInText(text);
      const fullResult = spillToolResult(dir, key, redacted, TOOL_RESULT_SPILL_MAX);
      store.patchMessage(threadId, row.id, { tool: { ...row.tool, fullResult } }, { kind: "hook.ingest", key });
    }
    return { ok: true };
  }

  async function scheduleTurnDigest(input: {
    botId: string;
    botName: string;
    threadId: string;
    turnId: string;
    driverKind: string | undefined;
    instanceId?: string;
    reply: string;
    from?: Message["from"];
    isCurrent: () => boolean;
    usage?: { input: number; output: number; cachedInput?: number; costUsd?: number | null };
    succeeded?: boolean;
  }): Promise<void> {
    const at = Date.now();
    const startedAt = turnStartedAt.get(input.threadId);
    turnStartedAt.delete(input.threadId);
    const checkpoint = turnCheckpoints.get(input.threadId);
    turnCheckpoints.delete(input.threadId);
    const memory = memoryRowsByThread.get(input.threadId) ?? [];
    memoryRowsByThread.delete(input.threadId);
    try {
      if (!input.isCurrent()) return;
      const activities = store.activePath(input.threadId);
      const digest = buildTurnDigest({
        turnId: input.turnId,
        botId: input.botId,
        threadId: input.threadId,
        at,
        durationMs: startedAt ? Math.max(0, at - startedAt) : 0,
        activities,
        memory,
        reply: input.reply,
        ...(input.usage ? { usage: input.usage } : {}),
        hookCoverage: coverageForDriver(input.driverKind, toolEvidence(activities, input.turnId), activities.some(m => m.kind === "activity" && m.turnId === input.turnId && m.tool?.itemId)),
      });
      const message = store.appendMessage(input.threadId, {
          role: "bot",
          kind: "digest",
          text: renderDigest(digest),
          digest,
          turnId: input.turnId,
          requestMessageId: activities.find(message => message.turnId === input.turnId && message.requestMessageId)?.requestMessageId,
          turnSucceeded: input.succeeded,
          ...(input.from ? { from: input.from } : {}),
        }, { kind: "digest.append", key: `${input.threadId}:${input.turnId}` });
      if (input.instanceId && !input.from) {
        const handed = store.taskByThread(input.botId, input.threadId)?.handedMessages?.[input.instanceId];
        if (handed) store.setHandedMessages(input.botId, input.threadId, input.instanceId,
          recordHanded(handed, store.activePath(input.threadId).filter(isContextMessage).map(row => row.id), [message.id]));
      }
      if (!checkpoint) return;
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout>;
      const capture = async () => {
        return checkpoints.diffWorkingTree(input.botId, checkpoint.cwd, checkpoint.hash, controller.signal);
      };
      let files: Awaited<ReturnType<typeof capture>>;
      try {
        files = await Promise.race([
          capture(),
          new Promise<null>(resolve => { timer = setTimeout(() => { controller.abort(); resolve(null); }, 3_000); }),
        ]);
      } finally {
        clearTimeout(timer!);
      }
      if (!files || !input.isCurrent() || !store.activePath(input.threadId).some(row => row.id === message.id)) return;
      const withFiles = buildTurnDigest({ ...digest, activities, memory, files });
      store.patchMessage(input.threadId, message.id, { digest: withFiles, text: renderDigest(withFiles) }, { kind: "digest.files", key: `${input.threadId}:${input.turnId}` });
    } catch (error) {
      console.error(`digest: could not record turn ${input.turnId} on ${input.threadId}:`, error instanceof Error ? error.message : error);
    } finally {
      // The diff above is queued ahead of this in the shadow repo, so the pre-turn commit has had its last reader.
      if (checkpoint) void checkpoints.release(checkpoint.botId, checkpoint.cwd, checkpoint.pin);
    }
  }

  return { ingestEngineHook, scheduleTurnDigest };
}
