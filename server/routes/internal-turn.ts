import type { ComputerCards } from "../host/computer-cards.ts";
import { LENT_COMPUTER_PREFIX, type IdleHandover } from "../host/idle-handover.ts";
import type { createBrowserHost } from "../host/browser.ts";
import type { AppConfig } from "../config.ts";
import type { BotRecord, GroupRecord, Message, Store } from "../store.ts";
import type { ChatApps } from "../chat-apps.ts";
import type { ControlState } from "../control-client.ts";
import type { DataContext } from "../data-context.ts";
import type { DataSheetRegistry } from "../data/sheet.ts";
import type { Handoffs } from "../delta-context.ts";
import type { HighLevelHost } from "../highlevel/host.ts";
import type { InternalCapability } from "../internal-capability.ts";
import type { LazyClaimTable } from "../lazy-computer-claims.ts";
import type { PreferenceTarget } from "../memory-forget.ts";
import type { RoutineRunTrigger } from "../routines.ts";
import type { RuntimeRouter } from "../browser/engines.ts";
import type { SavedSteps } from "../saved-steps/saved-steps.ts";
import type { Surface } from "../surface.ts";
import type { ToolResults } from "../tool-results.ts";
import type { TurnKind } from "../agents-turn.ts";
import type { TurnOwner } from "../turn-resources.ts";
import type { YourComputerCall } from "../../shared/your-computer.ts";
import type { createPhones } from "../host/phones.ts";
import type { createWorkComputers } from "../host/work-computers.ts";
import { LENT_OWN_BROWSER_REFUSED } from "../lent-screen-guidance.ts";
import { ATTACHMENTS_DIR } from "../attachments.ts";
import { BROWSER_UPLOAD_TOOL } from "../browser-runtime.ts";
import { BrowserUploadRefusal, uploadableFiles } from "../browser-upload.ts";
import { COMPUTER_OFF_REFUSAL, computerPickRefusal } from "../agents-turn.ts";
import { DATA_INTERNAL_MCP_PATH, dataRpc } from "../data/rpc.ts";
import { DataFailure } from "../data/types.ts";
import { HIGHLEVEL_INTERNAL_MCP_PATH } from "../highlevel/rpc.ts";
import { PHONE_INTERNAL_MCP_PATH } from "../phones/rpc.ts";
import { TOOL_RESULT_MAX_CHARS } from "../tool-results.ts";
import { appendMemoryLog } from "../workspace.ts";
import { botMemoryUpdate, ownersOwnAsk } from "../memory-forget.ts";
import { builtInBrowserEnabled } from "../config.ts";
import { chartRenderer, compileChart, dataEngine, validateVegaLite } from "../data/deps.ts";
import { chosenPlace, pickComputer } from "../computer-selection.ts";
import { cloudComputerRpc } from "../cloud-computer-tools.ts";
import { createAgentCard } from "../chat-widgets.ts";
import { parseSurface, surfaceLabel } from "../surface.ts";
import { peerStatus, peerStatusWords, reachablePeers } from "../peer-roster.ts";
import { stepContext } from "../browser-steps.ts";
import { PASS, dispatchRoutes } from "./table.ts";
import type { InternalRouteHandler } from "./internal.ts";

type BrowserHost = ReturnType<typeof createBrowserHost>;

export interface InternalTurnRouteDeps {
  aboutMeFacts: { learn(from: { botId: string; botName: string; }, texts: readonly string[]): number; forget(mentions: (text: string) => boolean): string[]; };
  attachmentNameInThread(threadId: string, path: string): string | null;
  browserIntegration: BrowserHost["browserIntegration"];
  browserRuntime: RuntimeRouter;
  browserSeats: { take(owner: TurnOwner, session: string, signal?: AbortSignal | undefined): Promise<string | null>; used(owner: TurnOwner, session: string): void; };
  cfg: AppConfig;
  chatApps: ChatApps;
  claimTurnResource(owner: TurnOwner, resource: string): boolean;
  claimedBoatId(capability: InternalCapability): string | undefined;
  computerCallGate(internalCapability: InternalCapability, signal?: AbortSignal | undefined, call?: YourComputerCall | undefined): Promise<ControlState>;
  computerPreviewSurface(bot: BotRecord, threadId?: string | undefined): Promise<"browser" | "off" | "cloud" | "local">;
  computerSelectionTurns: Map<string, { generation: string; botId: string; source: Message; text: string; dataContext?: DataContext | undefined; mounted?: Surface | undefined; selected?: Surface | undefined; previousSurface?: Surface | undefined; }>;
  confirmLentAction(capability: InternalCapability, kind: "terminal" | "files"): Promise<void>;
  connectorThread(botId: string, threadId: string): { bot: BotRecord; group: undefined; } | { bot: BotRecord; group: GroupRecord; } | null;
  currentBrowserSession: BrowserHost["currentBrowserSession"];
  dataExportRoots(bot: { id: string; cwd?: string | undefined; }): string[];
  dataSheets: DataSheetRegistry;
  directRequestOwners: Map<string, { generation: string; messageId?: string | undefined; generations: Set<string>; turnId: string | null; stopped?: boolean | undefined; automation?: RoutineRunTrigger | undefined; origin?: { kind: "user"; request: string; } | { kind: "outside"; } | undefined; personLine?: true | undefined; kind?: TurnKind | undefined; gmailDrafts?: Set<string> | undefined; }>;
  handoffs: Handoffs;
  highlevelHost: HighLevelHost;
  ingestEngineHook(capability: InternalCapability, body: unknown): { ok: boolean; ignored?: string | undefined; context?: string | undefined; hookSpecificOutput?: unknown; };
  internalCapabilityIsActive(capability: InternalCapability): boolean;
  lazyClaims: LazyClaimTable;
  liveTurnByThread: Map<string, string>;
  messageFileRootsForThread(senderId: string, threadId: string): string[];
  personPreference: { target(turn: InternalCapability, bot: { id: string; name: string; }): PreferenceTarget | null; };
  phones: Pick<ReturnType<typeof createPhones>, "handle">;
  roomFeedsBot(group: GroupRecord, bot: Pick<BotRecord, "visibility">): boolean;
  savedSteps: SavedSteps;
  computerCards: Pick<ComputerCards, "request">;
  selectTurnPlace(turn: { botId: string; threadId: string; generation: string; }, surface: Surface): boolean;
  selectableComputers(bot: BotRecord): Promise<{ reason?: string | undefined; surface: "browser" | "cloud" | "local"; label: string; available: boolean; ready: boolean; canStart: boolean; canCreate: boolean; }[]>;
  store: Store;
  toolResults: ToolResults;
  uploadPaths: BrowserHost["uploadPaths"];
  computerSeats: Pick<IdleHandover, "during">;
  workComputers: Pick<ReturnType<typeof createWorkComputers>, "lendsChrome" | "lendsScreen" | "browserRpc" | "rpc">;
}

export function createInternalTurnRoutes(deps: InternalTurnRouteDeps): InternalRouteHandler {
  const {
    aboutMeFacts, attachmentNameInThread, browserIntegration, browserRuntime, browserSeats, cfg, chatApps, claimTurnResource, computerCards,
    claimedBoatId, computerCallGate, computerPreviewSurface, computerSelectionTurns, confirmLentAction, connectorThread,
    currentBrowserSession, dataExportRoots, dataSheets, directRequestOwners, handoffs, highlevelHost, ingestEngineHook,
    internalCapabilityIsActive, lazyClaims, liveTurnByThread, messageFileRootsForThread, personPreference, phones, roomFeedsBot,
    savedSteps, selectTurnPlace, selectableComputers, store, toolResults, uploadPaths, workComputers, computerSeats,
  } = deps;
  return async ({ req, res, url, path, method, auth, json, readBody }, { internalCapability, internalSender, readInternalBody, requireActiveInternalCapability, memorySource }) => {
    if (path === "/api/internal/computer/select" && (method === "GET" || method === "POST")) {
      const source = computerSelectionTurns.get(internalCapability.threadId);
      const bot = store.projectBotForTask(internalSender.id, internalCapability.threadId);
      const canSelect = Boolean(source && source.generation === internalCapability.generation && bot && bot.computer !== "off");
      if (!bot) return json(res, 403, { error: "Computer selection belongs to a direct bot conversation." });
      const body = method === "POST" ? await readInternalBody() : {}, requested = body.surface;
      const request = directRequestOwners.get(internalCapability.threadId);
      const refusal = canSelect ? undefined : bot.computer === "off" ? COMPUTER_OFF_REFUSAL : computerPickRefusal(request?.generation === internalCapability.generation ? request.kind : undefined);
      if (method === "POST" && refusal) return json(res, 403, { error: refusal });
      if (requested === "person") {
        requireActiveInternalCapability();
        const asked = computerCards.request({ bot, threadId: internalCapability.threadId }, body);
        return "error" in asked ? json(res, asked.status, { error: asked.error })
          : json(res, 200, { status: "asked", message: "A card in this conversation asks the person to let you use the computer they are on. Say in one short line that you are waiting for them, then end this turn: Openpals resumes you with that computer's tools, or with their no." });
      }
      if (method === "POST" && requested !== "auto" && !parseSurface(requested)) {
        return json(res, 400, { error: "surface must be auto, cloud, local, browser, or person" });
      }
      const unoffered = undefined;
      const options = await selectableComputers(bot), chosen = chosenPlace(store.taskByThread(bot.id, internalCapability.threadId), bot.computer);
      const current = source ? source.mounted ?? "off" : await computerPreviewSurface(bot, bot.threadId);
      requireActiveInternalCapability();
      if (method === "GET") return json(res, 200, { current, canSelect, ...(refusal ? { why: refusal } : {}), ...(chosen ? { chosen, chosenNote: `The person chose ${surfaceLabel(chosen)} for this conversation, and auto keeps it while it is available. Select another place only when they ask for one or it is unavailable.` } : {}), options });
      if (computerSelectionTurns.get(internalCapability.threadId) !== source) return json(res, 409, { error: "The user request ended before its computer was selected." });
      if (unoffered) return json(res, 409, { error: unoffered, options });
      const claim = lazyClaims.get(internalCapability.threadId);
      const startsOnFirstCall = claim?.owner.generation === internalCapability.generation && claim.startsComputer === true && !claim.failed;
      const picked = pickComputer(options, requested, current, startsOnFirstCall, chosen);
      const option = picked.option;
      if (!option?.available) return json(res, 409, { error: option?.reason ?? "No configured computer or browser is available. Open the Screen panel to set one up.", options });
      if (!source!.selected && picked.current) {
        return json(res, 200, { status: "ready", surface: current, message: option.ready
          ? "This computer is already selected. Use its mounted tools."
          : "This computer is already selected. It starts on its first call; use its mounted tools." });
      }
      if (!selectTurnPlace(internalCapability, option.surface)) return json(res, 409, { error: "A computer switch is already pending. End this turn to continue there." });
      return json(res, 200, { status: "pending", surface: option.surface,
        message: `End this turn now without using the previous computer tools. Openpals will continue the original request on ${option.label} with a fresh tool connection.` });
    }
    if (method === "POST" && path === "/api/internal/hook") {
      const body = await readInternalBody();
      return json(res, 200, ingestEngineHook(internalCapability, body));
    }
    if (method === "POST" && path === "/api/internal/tool-result") {
      const body = await readInternalBody();
      if (!body || typeof body.text !== "string" || !body.text || body.text.length > TOOL_RESULT_MAX_CHARS ||
        (body.truncated !== undefined && typeof body.truncated !== "boolean")) {
        return json(res, 400, { error: "Expected bounded text and an optional truncated boolean." });
      }
      return json(res, 201, toolResults.save(internalCapability, body.text, body.truncated));
    }
    if (method === "GET" && path === "/api/internal/tool-result") {
      const id = url.searchParams.get("id") ?? "";
      const offset = Number(url.searchParams.get("offset") ?? "0");
      if (!/^r-[0-9a-f-]{36}$/.test(id) || !Number.isSafeInteger(offset) || offset < 0) {
        return json(res, 400, { error: "Expected a saved result id and a non-negative integer offset." });
      }
      const result = toolResults.read(internalCapability, id, offset);
      return result ? json(res, 200, result) : json(res, 404, { error: "Saved result unavailable in this bot's conversation, expired, or offset out of range. Do not repeat an action to retrieve its output." });
    }
    if (method === "POST" && path === "/api/internal/options-card") {
      if (!connectorThread(internalSender.id, internalCapability.threadId)) {
        return json(res, 403, { error: "source conversation does not belong to sender" });
      }
      const body = await readInternalBody();
      requireActiveInternalCapability();
      const result = await createAgentCard({
        store,
        bot: internalSender, apps: chatApps, folders: async () => messageFileRootsForThread(internalSender.id, internalCapability.threadId).filter((root) => root !== ATTACHMENTS_DIR),
        threadId: internalCapability.threadId,
        input: body, authored: (id) => handoffs.authored(internalCapability.threadId, internalCapability.generation, id),
      });
      return result.ok
        ? json(res, 201, { messageId: result.messageId, ...("masked" in result && result.masked ? { masked: true } : {}), ...("leftOut" in result && result.leftOut ? { leftOut: result.leftOut } : {}) })
        : json(res, result.status, { error: result.error });
    }
    // Notes from a room fewer people can see than this bot would carry its words to everyone who can see the bot.
    if ((path === "/api/internal/memory" || path === "/api/internal/memory/log") && method === "POST") {
      if (internalSender.memoryEnabled === false) {
        return json(res, 403, { error: "Memory is disabled for this bot." });
      }
      const room = store.groupByThread(internalCapability.threadId);
      if (room && !roomFeedsBot(room, internalSender)) {
        return json(res, 403, { error: "This room is visible to fewer people than you are, so notes from it can't go into your memory. Keep them in the room." });
      }
    }
    const ownersWrite = <T,>(write: () => T): T => write();
    if (method === "POST" && path === "/api/internal/memory") {
      const body = await readInternalBody();
      const ownersAsk = (!store.groupByThread(internalCapability.threadId) && ownersOwnAsk(store.activePath(internalCapability.threadId)));
      const result = ownersWrite(() => botMemoryUpdate(internalSender.id, body, { source: memorySource(), aboutMe: ownersAsk ? aboutMeFacts : null,
        prefer: body?.action === "prefer" ? personPreference.target(internalCapability, internalSender) : null }));
      return json(res, result.ok ? 200 : result.code === "conflict" ? 409 : 400, result);
    }
    if (method === "POST" && path === "/api/internal/memory/log") {
      const body = await readInternalBody();
      const result = ownersWrite(() => appendMemoryLog(internalSender.id, body.text, { source: memorySource() }));
      return json(res, result.ok ? 200 : 400, result);
    }
    if (method === "POST" && path === "/api/internal/browser/mcp") {
      const body = await readInternalBody();
      const bot = store.projectBotForTask(internalCapability.botId, internalCapability.threadId) ?? store.bot(internalCapability.botId);
      if (!bot || bot.browser === false || bot.computer === "off" || !builtInBrowserEnabled(cfg)) {
        return json(res, 403, { error: "browser tools are not enabled for this bot" });
      }
      // A bot working on a lent computer whose person connected their Chrome browses there, in that Chrome.
      const lentChrome = bot.computer === "cloud" && bot.cloudBackend === "lent" && bot.lentComputerId && workComputers.lendsChrome(bot.lentComputerId) ? bot.lentComputerId : null;
      const lentScreen = !lentChrome && bot.computer === "cloud" && bot.cloudBackend === "lent" && bot.lentComputerId && workComputers.lendsScreen(bot.lentComputerId);
      if (lentScreen && body?.method === "tools/call") {
        return json(res, 200, { result: { isError: true, content: [{ type: "text", text: LENT_OWN_BROWSER_REFUSED }] } });
      }
      if (lentChrome) {
        const abort = new AbortController();
        res.once("close", () => { if (!res.writableEnded) abort.abort(); });
        return json(res, 200, { result: await savedSteps.journalCall(internalCapability, directRequestOwners.get(internalCapability.threadId), "agent-browser", body, () => workComputers.browserRpc(body, { computerId: lentChrome, botId: bot.id, assertActive: requireActiveInternalCapability,
          active: () => !abort.signal.aborted && internalCapabilityIsActive(internalCapability) })) });
      }
      const browser = await browserIntegration(bot.id, bot.browserProfile);
      if (!browser || browser.session !== internalCapability.browserSession) {
        return json(res, 409, { error: "this browser profile changed; start a new turn" });
      }
      if (body?.method !== "tools/list" && body?.method !== "tools/call") {
        return json(res, 400, { error: "unsupported browser method" });
      }
      if (body.method === "tools/call") {
        const abort = new AbortController();
        res.once("close", () => { if (!res.writableEnded) abort.abort(); });
        const refused = await browserSeats.take(internalCapability, browser.session, abort.signal); requireActiveInternalCapability();
        if (refused) return json(res, 200, { result: { isError: true, content: [{ type: "text", text: refused }] } });
      }
      let params = body.params;
      if (body.method === "tools/call" && params?.name === BROWSER_UPLOAD_TOOL) {
        const upload = uploadableFiles(params.arguments?.files, messageFileRootsForThread(bot.id, internalCapability.threadId));
        if ("error" in upload) return json(res, 200, { result: { isError: true, content: [{ type: "text", text: upload.error }] } });
        try {
          params = { ...params, arguments: { ...params.arguments, files: await uploadPaths(upload.files.map((file, i) => ({ file, name: attachmentNameInThread(internalCapability.threadId, params.arguments.files[i]) })), browser.session, browser.spec) } };
        } catch (error) { requireActiveInternalCapability(); if (!(error instanceof BrowserUploadRefusal)) throw error; return json(res, 200, { result: { isError: true, content: [{ type: "text", text: error.message }] } }); }
      }
      const result = await savedSteps.journalCall(internalCapability, directRequestOwners.get(internalCapability.threadId), "agent-browser", { ...body, params }, () => browserRuntime.agentRpc(browser.session, browser.spec, body.method, params, () => {
        requireActiveInternalCapability();
        const current = store.bot(bot.id);
        if (!current || current.browser === false || current.computer === "off" || !builtInBrowserEnabled(cfg) ||
            currentBrowserSession(current.id, current.browserProfile) !== browser.session) {
          throw Object.assign(new Error("Browser access changed while connecting."), { status: 409 });
        }
        if (body.method === "tools/call" && !claimTurnResource(internalCapability, `browser:${browser.session}`)) {
          throw Object.assign(new Error("another thread is using this browser — pause browser work until that thread finishes"), { status: 409 });
        }
      }, stepContext(bot, internalCapability, () => liveTurnByThread.get(internalCapability.threadId) ?? null)));
      requireActiveInternalCapability(); if (body.method === "tools/call") browserSeats.used(internalCapability, browser.session);
      return json(res, 200, { result });
    }
    // The turn's capability names its Boat; the Boat credential stays here.
    if (await dispatchRoutes([savedSteps.journalRoutes({ capability: internalCapability, readBody: readInternalBody })], { req, res, url, path, method, auth, json, readBody })) return; if (method === "POST" && path === "/api/internal/computer/mcp") {
      const body = await readInternalBody();
      const lentComputerId = internalCapability.lentComputerId;
      if (lentComputerId) {
        const abort = new AbortController();
        res.once("close", () => { if (!res.writableEnded) abort.abort(); });
        return json(res, 200, { result: await savedSteps.journalCall(internalCapability, directRequestOwners.get(internalCapability.threadId), "cua", body, () => computerSeats.during(`${LENT_COMPUTER_PREFIX}${lentComputerId}`, internalCapability, () => workComputers.rpc(body, {
          computerId: lentComputerId, gate: () => computerCallGate(internalCapability, abort.signal),
          confirm: (kind) => confirmLentAction(internalCapability, kind), assertActive: requireActiveInternalCapability,
          active: () => !abort.signal.aborted && internalCapabilityIsActive(internalCapability),
        }))) });
      }
      if (internalCapability.boxId === undefined) return json(res, 403, { error: "this turn has no cloud computer" });
      const abort = new AbortController();
      res.once("close", () => { if (!res.writableEnded) abort.abort(); });
      return json(res, 200, { result: await cloudComputerRpc(body, {
        cfg, signal: abort.signal, folder: () => messageFileRootsForThread(internalCapability.botId, internalCapability.threadId)[0],
        boxId: () => internalCapability.boxId ?? claimedBoatId(internalCapability),
        gate: () => computerCallGate(internalCapability, abort.signal),
        assertActive: requireActiveInternalCapability,
      }) });
    }
    // DuckDB runs here on the bot's own database; the agent process holds only the turn's capability.
    if (method === "POST" && path === DATA_INTERNAL_MCP_PATH) {
      const body = await readInternalBody();
      const unavailable = dataEngine.unavailable();
      if (unavailable !== null) return json(res, 503, { error: `Data tools are unavailable: ${unavailable}` });
      const abort = new AbortController();
      res.once("close", () => { if (!res.writableEnded) abort.abort(); });
      let database;
      try {
        database = await dataEngine.forBot(internalSender.id);
      } catch (error) {
        if (error instanceof DataFailure) return json(res, 503, { error: error.message });
        throw error;
      }
      requireActiveInternalCapability();
      return json(res, 200, { result: await dataRpc(body, {
        database, sheet: dataSheets.for(internalSender.id),
        compileChart, validateVegaLite, renderer: chartRenderer,
        exportRoots: () => dataExportRoots(internalSender),
        signal: abort.signal, assertActive: requireActiveInternalCapability,
        onShow: (card) => {
          store.appendMessage(internalCapability.threadId, {
            role: "bot", kind: "activity", tool: { name: "data_show", ok: true },
            dataResult: { botId: internalSender.id, cardId: card.id, title: card.title, kind: card.kind, sql: card.sql },
            ...(store.groupByThread(internalCapability.threadId)
              ? { from: { botId: internalSender.id, name: internalSender.name, color: internalSender.color } } : {}),
          });
        },
      }) });
    }
    // The CRM tokens stay here; the agent process holds only the turn's capability, and every call gets the live bot's verdict.
    if (method === "POST" && path === HIGHLEVEL_INTERNAL_MCP_PATH) {
      return json(res, 200, { result: await highlevelHost.handle(await readInternalBody(), internalCapability, requireActiveInternalCapability) });
    }
    if (method === "POST" && path === PHONE_INTERNAL_MCP_PATH) {
      return json(res, 200, { result: await phones.handle(await readInternalBody(), internalCapability, requireActiveInternalCapability) });
    }
    if (method === "POST" && path === "/api/internal/phone/claim") {
      requireActiveInternalCapability();
      if (!claimTurnResource(internalCapability, "computer:phone")) {
        return json(res, 409, { error: "another thread is using the phone" });
      }
      return json(res, 200, { claimed: true });
    }
    if (method === "GET" && path === "/api/internal/agents") {
      const sender = internalSender;
      const bots = reachablePeers(store.bots, sender)
        .map((b) => {
          const status = peerStatus(b.activity, b.busy);
          return {
            id: b.id,
            name: b.name,
            model: b.modelSelection.model,
            busy: !!b.busy,
            status,
            statusText: peerStatusWords(status),
            title: b.title || undefined,
            description: b.description || undefined,
          };
        });
      return json(res, 200, { bots });
    }
    return PASS;
  };
}
