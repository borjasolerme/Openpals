import type { BotRecord, GroupRecord, Store } from "../store.ts";
import type { Coordinator, HandoffOpener, HandoffStatus } from "../coordinator.ts";
import type { InternalCapability } from "../internal-capability.ts";
import type { createDelegatedLevel } from "../host/delegated-level.ts";
import { requestWorkOrigin } from "../peer-provenance.ts";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { PASS, type RouteHandler } from "./table.ts";

export interface TestingCapabilityRouteDeps {
  ENDED: ReadonlySet<HandoffStatus>;
  MAX_COMMS_DEPTH: number;
  activeInternalGenerationByThread: Map<string, string>;
  approvalModeForTurn(bot: BotRecord, peerInitiated?: boolean, threadId?: string): "ask" | "edits" | "auto" | "full" | "custom";
  beginInternalCapabilityGeneration(threadId: string): string;
  connectorThread(botId: string, threadId: string): { bot: BotRecord; group: undefined; } | { bot: BotRecord; group: GroupRecord; } | null;
  coordinator: Coordinator;
  delegatedLevel: Pick<ReturnType<typeof createDelegatedLevel>, "roomTurn">;
  handoffOpener(capability: Pick<InternalCapability, "threadId" | "botId" | "externalRuntime">, threadId: string): HandoffOpener | undefined;
  mintInternalCapability(capability: Omit<InternalCapability, "turnStartedAt" | "orphanExpiresAt">, { perTurn }?: { perTurn?: boolean | undefined; }): string;
  standInRoots: Set<string>;
  store: Store;
}

export function createTestingCapabilityRoutes(deps: TestingCapabilityRouteDeps): RouteHandler {
  const {
    ENDED, MAX_COMMS_DEPTH, activeInternalGenerationByThread, approvalModeForTurn, beginInternalCapabilityGeneration,
    connectorThread, coordinator, delegatedLevel, handoffOpener, mintInternalCapability, standInRoots, store,
  } = deps;
  return async ({ req, res, path, method, json, readBody }) => {
    // Test-only routes exist only when the launcher sets a high-entropy test key, which production builds never set.
    if (method === "POST" && path === "/api/testing/internal-capability") {
      const expected = process.env.OMB_TEST_INTERNAL_CAPABILITY_KEY ?? "";
      const actual = Array.isArray(req.headers["x-openmausbot-test-capability"])
        ? ""
        : String(req.headers["x-openmausbot-test-capability"] ?? "");
      const expectedBytes = Buffer.from(expected);
      const actualBytes = Buffer.from(actual);
      if (
        !expected ||
        actualBytes.length !== expectedBytes.length ||
        !timingSafeEqual(actualBytes, expectedBytes)
      ) return json(res, 404, { error: "not found" });
      const parsed = z.object({
        botId: z.string().regex(/^[\w-]{1,128}$/),
        threadId: z.string().regex(/^[\w-]{1,128}$/),
        kind: z.enum(["agents", "connectors", "computer", "data", "highlevel", "device"]).default("agents"),
        depth: z.number().int().min(0).max(MAX_COMMS_DEPTH).default(0),
        skillAuthoring: z.boolean().default(false),
        deliversSavedFiles: z.boolean().default(false),
      }).strict().safeParse(await readBody(req));
      if (!parsed.success || !store.bot(parsed.data.botId)) {
        return json(res, 400, { error: "invalid test capability" });
      }
      const live = activeInternalGenerationByThread.get(parsed.data.threadId);
      const liveRoot = live ? coordinator.node(live) : undefined;
      const generation = liveRoot && !ENDED.has(liveRoot.status) && !standInRoots.has(live!) ? live! : beginInternalCapabilityGeneration(parsed.data.threadId);
      if (generation !== live) {
        standInRoots.add(generation);
        const minted = store.bot(parsed.data.botId)!;
        const threadId = parsed.data.threadId;
        const owner = connectorThread(minted.id, threadId);
        const latestUser = [...store.activePath(threadId)].reverse().find((message) => message.role === "user" && message.kind === "text" && message.text);
        const opener = handoffOpener({ botId: minted.id, threadId }, threadId);
        coordinator.beginTurn({
          id: generation, address: { botId: minted.id, threadId, ...(owner?.group ? { groupId: owner.group.id } : {}) }, brief: latestUser?.text ?? "",
          level: owner?.group ? delegatedLevel.roomTurn(minted, threadId, undefined) : approvalModeForTurn(store.projectBotForTask(minted.id, threadId) ?? minted, false, threadId),
          ...(opener ? { opener } : {}), origin: requestWorkOrigin({ line: latestUser }),
        });
      }
      const { deliversSavedFiles, ...grants } = parsed.data;
      const token = mintInternalCapability({
        ...grants,
        ...(deliversSavedFiles ? { deliversSavedFiles } : {}),
        generation,
        createdBots: 0,
        openedThreads: 0,
      });
      return json(res, 201, { token });
    }
    return PASS;
  };
}
