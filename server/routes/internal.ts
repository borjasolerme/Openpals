import type { BotRecord, GroupRecord, Store } from "../store.ts";
import type { Coordinator, HandoffView } from "../coordinator.ts";
import type { HelperToolContext } from "./helper-tools.ts";
import type { InternalCapability } from "../internal-capability.ts";
import type { InternalMcpDeps } from "./internal-mcp.ts";
import type { Surface } from "../surface.ts";
import type { WaitRouteContext } from "./waits.ts";
import type { createSecretCards } from "../host/secret-cards.ts";
import type { createTraceRecorder } from "../usage-trace/recorder.ts";
import { ATTACHMENTS_DIR } from "../attachments.ts";
import { COMPUTER_JOURNAL_PATH } from "../saved-steps/saved-steps.ts";
import { DATA_INTERNAL_MCP_PATH } from "../data/rpc.ts";
import { HIGHLEVEL_INTERNAL_MCP_PATH } from "../highlevel/rpc.ts";
import { PHONE_INTERNAL_MCP_PATH } from "../phones/rpc.ts";
import { READ_AND_DRAFT_REFUSAL, type ReadAndDraft } from "../read-and-draft.ts";
import { TURN_ENDED_REFUSAL } from "../turn-dispatch-guard.ts";
import { createInternalCredentialRequestRoutes } from "./secret-cards.ts";
import { createInternalMcpRoutes } from "./internal-mcp.ts";
import { createInternalSignInRoutes } from "./sign-in.ts";
import { createInternalThreadRoutes } from "./internal-threads.ts";
import { createToolTimingRoute } from "./usage.ts";
import { memorySourceLabel } from "../workspace.ts";
import { queuedThreadPosition } from "../steer-queue.ts";
import { PASS, dispatchRoutes, type RouteContext, type RouteHandler } from "./table.ts";

export interface InternalCall {
  internalCapability: InternalCapability;
  internalSender: BotRecord;
  readInternalBody(): Promise<any>;
  requireActiveInternalCapability(): void;
  delegatedThisTurn(taskId: string): void;
  memorySource(): string;
}

/** Called only behind the internal capability gate: `call` holds the authorized capability and its bot. */
export type InternalRouteHandler = (ctx: RouteContext, call: InternalCall) => Promise<unknown>;

export interface InternalRouteDeps {
  EXTERNAL_RUNTIME_GENERATION: string;
  authorizedInternalCapability(header: string | string[] | undefined): InternalCapability | null;
  /** What the caller is told when `authorizedInternalCapability` finds nothing. */
  refusedInternalCall(header: string | string[] | undefined, call: string): string;
  connectorThread(botId: string, threadId: string): { bot: BotRecord; group: undefined; } | { bot: BotRecord; group: GroupRecord; } | null;
  coordinator: Coordinator;
  externalRuntimeMayCall(method: string, path: string): boolean;
  internalCapabilityIsActive(capability: InternalCapability): boolean;
  internalToolRoutes(ctx: HelperToolContext & { threadId: string; }): Promise<void | typeof PASS>;
  mcpServerDeps(sender: BotRecord, threadId: string): Omit<InternalMcpDeps, "readBody">;
  messageFileRootsForThread(senderId: string, threadId: string): string[];
  readAndDraft: ReadAndDraft;
  queuedStatus(node: HandoffView, showTitle?: ((threadId: string) => boolean) | undefined): string;
  requestSignIn(from: BotRecord, threadId: string, rawSite: unknown, rawReason: unknown): Promise<{ messageId: string; site: string; place: Surface; } | { status: number; error: string; }>;
  secretCards: Pick<ReturnType<typeof createSecretCards>, "requestCredential">;
  store: Store;
  threadBusy(botId: string, threadId: string): boolean;
  usageTrace: Pick<ReturnType<typeof createTraceRecorder>, "timeServed" | "receipt">;
  waitRoutes(ctx: WaitRouteContext): Promise<void | typeof PASS>;
  waitTurnChecks(capability: InternalCapability, sender: BotRecord): Pick<WaitRouteContext, "sourceRefusal" | "hostRefusal" | "peer">;
  turnRoutes: InternalRouteHandler;
  requestRoutes: InternalRouteHandler;
  recallRoutes: InternalRouteHandler;
  coordinationRoutes: InternalRouteHandler;
  connectorRoutes: InternalRouteHandler;
}
export function createInternalRoutes(deps: InternalRouteDeps): RouteHandler {
  const {
    EXTERNAL_RUNTIME_GENERATION, authorizedInternalCapability, refusedInternalCall, connectorThread, coordinator, externalRuntimeMayCall, internalCapabilityIsActive,
    internalToolRoutes, mcpServerDeps, messageFileRootsForThread, readAndDraft, queuedStatus, requestSignIn, secretCards, store, threadBusy, usageTrace,
    waitRoutes, waitTurnChecks, turnRoutes, requestRoutes, recallRoutes, coordinationRoutes, connectorRoutes,
  } = deps;
  return async (ctx) => {
    const { req, res, url, path, method, auth, json, readBody } = ctx;
    if (path.startsWith("/api/internal/")) {
      const internalCapability = authorizedInternalCapability(req.headers.authorization);
      if (!internalCapability) {
        return json(res, 401, { error: refusedInternalCall(req.headers.authorization, `${method} ${path}`) });
      }
      const internalSender = store.bot(internalCapability.botId);
      if (!internalSender) {
        return json(res, 401, { error: "unauthorized: this bot no longer exists" });
      }
      if (internalCapability.generation === EXTERNAL_RUNTIME_GENERATION && !externalRuntimeMayCall(method, path)) {
        return json(res, 403, { error: "an external runtime can only list its peers, hand them work with coordinate_bots and read assignment_status" });
      }
      if (readAndDraft.refusesRoute(internalSender, internalCapability.threadId, method, path)) return json(res, 403, { error: READ_AND_DRAFT_REFUSAL });
      const requiredCapabilityKind = path === "/api/internal/hook"
        ? "hooks"
        : path === "/api/internal/browser/mcp"
        ? "browser"
        : path === DATA_INTERNAL_MCP_PATH
        ? "data"
        : path === HIGHLEVEL_INTERNAL_MCP_PATH
        ? "highlevel"
        : path === PHONE_INTERNAL_MCP_PATH
        ? "device"
        : path === "/api/internal/phone/claim"
        ? "phone"
        : path.startsWith("/api/internal/connectors/")
        ? "connectors"
        : path === "/api/internal/computer-control" || path === "/api/internal/computer/mcp" || path === COMPUTER_JOURNAL_PATH
          ? "computer"
          : "agents";
      if (internalCapability.kind !== requiredCapabilityKind) {
        return json(res, 403, { error: "this internal capability cannot access that service" });
      }
      if (requiredCapabilityKind !== "agents" && requiredCapabilityKind !== "hooks") usageTrace.timeServed(req, res, internalCapability.threadId);
      // The opaque bearer is the authority: refuse disagreeing sender ids, so a Full bot cannot reuse its token to impersonate a peer.
      for (const key of ["self", "fromBotId", "botId"] as const) {
        const claimed = url.searchParams.get(key);
        if (claimed !== null && claimed !== internalSender.id) {
          return json(res, 403, { error: "the internal capability belongs to a different bot" });
        }
      }
      const claimedThread = url.searchParams.get("fromThreadId");
      if (claimedThread !== null && claimedThread !== internalCapability.threadId) {
        return json(res, 403, { error: "the internal capability belongs to a different conversation" });
      }
      const readInternalBody = async () => {
        const body = await readBody(req);
        // Authorization at header time is not a lease: if the owning turn settled meanwhile, die before any side effect.
        if (!internalCapabilityIsActive(internalCapability)) {
          throw Object.assign(new Error(TURN_ENDED_REFUSAL), { status: 401 });
        }
        if (body && typeof body === "object" && !Array.isArray(body)) {
          for (const key of ["fromBotId", "botId"] as const) {
            if (body[key] !== undefined && String(body[key]) !== internalSender.id) {
              throw Object.assign(new Error("the internal capability belongs to a different bot"), { status: 403 });
            }
          }
          for (const key of ["fromThreadId", "threadId"] as const) {
            if (body[key] !== undefined && String(body[key]) !== internalCapability.threadId) {
              throw Object.assign(new Error("the internal capability belongs to a different conversation"), { status: 403 });
            }
          }
        }
        return body;
      };
      const requireActiveInternalCapability = () => {
        if (!internalCapabilityIsActive(internalCapability)) {
          throw Object.assign(new Error(TURN_ENDED_REFUSAL), { status: 401 });
        }
      };
      const botFolders = async () => messageFileRootsForThread(internalSender.id, internalCapability.threadId).filter((root) => root !== ATTACHMENTS_DIR); if (await internalToolRoutes({ method, path, res, json, botId: internalSender.id, threadId: internalCapability.threadId, readBody: readInternalBody, folders: botFolders }) !== PASS || await waitRoutes({ method, path, res, json, botId: internalSender.id, threadId: internalCapability.threadId, readBody: readInternalBody, ...waitTurnChecks(internalCapability, internalSender) }) !== PASS) return;
      const delegatedThisTurn = (taskId: string) => {
        (internalCapability.delegatedThisTurn ??= new Set()).add(taskId);
      };
      const memorySource = (): string => memorySourceLabel({
        room: store.groupByThread(internalCapability.threadId),
        task: store.taskByThread(internalSender.id, internalCapability.threadId),
        threadId: internalCapability.threadId,
      });
      const call: InternalCall = { internalCapability, internalSender, readInternalBody, requireActiveInternalCapability, delegatedThisTurn, memorySource };
      if (await turnRoutes(ctx, call) !== PASS) return;
      if (await dispatchRoutes([createInternalThreadRoutes({
        store, coordinator, from: internalSender, fromThreadId: internalCapability.threadId,
        ownsThread: (botId, threadId) => Boolean(connectorThread(botId, threadId)),
        shown: (id) => !readAndDraft.confines(id),
        threadBusy, queuedThreadPosition, queuedReason: queuedStatus,
      }), createToolTimingRoute(usageTrace, internalCapability.threadId)], { req, res, url, path, method, auth, json, readBody })) return;
      if (await requestRoutes(ctx, call) !== PASS) return;
      if (await recallRoutes(ctx, call) !== PASS) return;
      if (await coordinationRoutes(ctx, call) !== PASS) return;
      if (await dispatchRoutes([createInternalMcpRoutes({
        ...mcpServerDeps(internalSender, internalCapability.threadId), readBody: readInternalBody,
      })], { req, res, url, path, method, auth, json, readBody })) return;
      if (await dispatchRoutes([createInternalCredentialRequestRoutes({ readBody: readInternalBody, request: (body) => secretCards.requestCredential(internalSender, internalCapability.threadId, body) })], { req, res, url, path, method, auth, json, readBody })) return;
      if (await dispatchRoutes([createInternalSignInRoutes({
        readBody: readInternalBody,
        request: (site, reason) => requestSignIn(internalSender, internalCapability.threadId, site, reason),
      })], { req, res, url, path, method, auth, json, readBody })) return;
      if (await connectorRoutes(ctx, call) !== PASS) return;
      return json(res, 404, { error: "unknown internal endpoint" });
    }
    return PASS;
  };
}
