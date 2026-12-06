import type { HostTurnResult } from "../coordinator.ts";
import { type BrowserCleanupCoordinator, requireBrowserCleanupAcknowledged } from "../browser-lifecycle-cleanup.ts";
import * as boat from "../boat.ts";
import { dataEngine } from "../data/deps.ts";
import type { DataSheetRegistry } from "../data/sheet.ts";
import { boatCreateRecoverySnapshot } from "../boat-create-idempotency.ts";
import { boatDeletionSnapshot } from "../boat-delete-journal.ts";
import { vpsLeftBehindNotice } from "../cloud-backend.ts";
import type { createMemoryUpkeep } from "../memory-upkeep.ts";
import type { createCacheKeepWarm } from "../cache-keepwarm.ts";
import type { createSkillReview } from "../skill-review.ts";
import type { AppConfig } from "../config.ts";
import type { ComputerControl } from "../computer-control.ts";
import { cancelPeerApprovalsFor } from "../peer-approval.ts";
import type { BotRecord, GroupRecord, Store } from "../store.ts";
import * as vps from "../vps-computer.ts";
import { vpsConfigForBot, vpsSshAliasForBot } from "../vps-hosts.ts";
import type { RoutineManager } from "../routines.ts";
import type { CalendarCallManager } from "../calendar-calls.ts";
import type { createBrowserHost } from "./browser.ts";
import type { TeamSetupRequest } from "../../shared/team-setup.ts";
import type { RemoteComputerProvider } from "../routes/bot-computer.ts";
import type { createWarmSummaryHost } from "./warm-summary-host.ts";

export interface BotDeletionDeps {
  activeGroupTurnForBot(botId: string): { group: GroupRecord; threadId: string; } | null;
  activeVpsThreads: Map<string, Set<string>>;
  boatLifecycleBusyBots: Set<string>;
  browserCleanup: BrowserCleanupCoordinator;
  browserLive: ReturnType<typeof createBrowserHost>["browserLive"];
  cacheKeepWarm: ReturnType<typeof createCacheKeepWarm>;
  calendarCalls(): CalendarCallManager | null;
  cfg: AppConfig;
  claimBotComputerLifecycle(botId: string, allowPreview?: boolean): () => void;
  claimPhoneSecretBotDeletion(botId: string): (() => void) | null;
  clearTurnDigestState(threadId: string): void;
  computerControl: ComputerControl;
  computerControlRevision: Map<string, number>;
  computerProviderConfigTransitions: Set<RemoteComputerProvider>;
  dataSheets: DataSheetRegistry;
  directTurnBots: Map<string, BotRecord>;
  directTurnGenerationByThread: Map<string, string>;
  forgetTemporaryBrowser: ReturnType<typeof createBrowserHost>["forgetTemporaryBrowser"];
  hasDirectDispatch(botId: string): boolean;
  interruptAllDirectThreads(botId: string): Promise<void>;
  lastReply: Map<string, string>;
  managedBoatOwners(): boat.ManagedBoatOwner[];
  memoryUpkeep: ReturnType<typeof createMemoryUpkeep>;
  purgeTurnAttachmentsForThread(threadId: string): void;
  revokeInternalCapabilitiesForThread(threadId: string): void;
  routines(): RoutineManager | null;
  settleDirectFollowup(generation: string | undefined, outcome?: (HostTurnResult)): void;
  skillReview: ReturnType<typeof createSkillReview>;
  stopScreenPoller(botId: string, threadId?: string): void;
  store: Store;
  warmSummaries: ReturnType<typeof createWarmSummaryHost>;
}

export function createBotDeletion(deps: BotDeletionDeps) {
  const {
    activeGroupTurnForBot, activeVpsThreads, boatLifecycleBusyBots, browserCleanup, browserLive, cacheKeepWarm, cfg, claimBotComputerLifecycle,
    claimPhoneSecretBotDeletion, clearTurnDigestState, computerControl, computerControlRevision, computerProviderConfigTransitions, dataSheets,
    directTurnBots, directTurnGenerationByThread, forgetTemporaryBrowser, hasDirectDispatch, interruptAllDirectThreads, lastReply, managedBoatOwners,
    memoryUpkeep, purgeTurnAttachmentsForThread, revokeInternalCapabilitiesForThread, settleDirectFollowup, skillReview, stopScreenPoller, store,
    warmSummaries,
  } = deps;

  async function deleteBotWithLifecycle(botId: string, revalidate: () => void = () => {}, setupRequest?: TeamSetupRequest) {
    const deletionResponse = (status: number, body: { error?: string; ok?: boolean; notice?: string }) => ({ status, body });
        revalidate();
        const bot = store.bot(botId);
        if (!bot) return deletionResponse( 404, { error: "no such bot" });
        if (computerProviderConfigTransitions.size > 0) {
          return deletionResponse( 409, { error: "computer provider settings are being updated — wait before deleting this bot" });
        }
        if (boatLifecycleBusyBots.has(bot.id)) {
          return deletionResponse( 409, { error: "wait for this bot's cloud computer action to finish before deleting the bot" });
        }
        const activeRoutine = deps.routines()!.activeRunForBot(bot.id);
        if (activeRoutine) {
          return deletionResponse( 409, {
            error: "stop this bot's active routine before deleting the bot",
          });
        }
        const activeGroup = activeGroupTurnForBot(bot.id);
        if (activeGroup) {
          return deletionResponse( 409, {
            error: `stop this bot's work in channel ${activeGroup.group.name} before deleting the bot`,
          });
        }
        if ((boat.boatConfigured(cfg) || vpsSshAliasForBot(cfg, bot)) && (bot.busy || hasDirectDispatch(bot.id))) {
          return deletionResponse( 409, { error: "stop this bot's work before checking and deleting its cloud computer" });
        }
        const botBoatRecovery = boatCreateRecoverySnapshot().filter((entry) => entry.botId === bot.id);
        const botBoatDeletions = boatDeletionSnapshot().filter((entry) => entry.ownerBotId === bot.id);
        if (botBoatRecovery.some((entry) => !entry.resolved)) {
          return deletionResponse( 409, {
            error: "finish reconciling this bot's pending cloud computer creation before deleting it — check boat.dev, then retry Boat setup",
          });
        }
        // Claim the bot, its channels and its computer lifecycle before the first await, so a save cannot begin halfway through teardown.
        const releaseComputerLifecycle = claimBotComputerLifecycle(bot.id);
        const releasePhoneSecretMutation = claimPhoneSecretBotDeletion(bot.id);
        if (!releasePhoneSecretMutation) {
          releaseComputerLifecycle();
          return deletionResponse( 409, { error: "this bot or one of its channels is securely saving a credential" });
        }
        try {
          const vpsInventory = await vps.listManagedVpsComputers(vpsConfigForBot(cfg, bot), managedBoatOwners());
          // A server that cannot answer never keeps the bot: it is deleted, and the answer says what may be left there.
          const vpsLeftOn = vpsInventory.configured && !vpsInventory.available ? vpsSshAliasForBot(cfg, bot) : null;
          const ownedVpsComputers = vpsInventory.instances.filter((instance) => instance.ownerBotId === bot.id);

          if ((botBoatRecovery.length > 0 || botBoatDeletions.length > 0) && !boat.boatConfigured(cfg)) {
            return deletionResponse(409, {
              error: "Reconnect the Boat account that owns this bot's remembered cloud computer, then retry deletion",
            });
          }
          const cloudInventory = await boat.listManagedBoats(cfg, managedBoatOwners());
          if (cloudInventory.configured && !cloudInventory.available) {
            return deletionResponse( 503, {
              error: `${cloudInventory.problem ?? "cloud computer inventory is unavailable"}. The bot was kept so its computer can be retried safely`,
            });
          }
          const ownedBoatComputers = cloudInventory.instances.filter((instance) => instance.ownerBotId === bot.id);

          // Revalidate and record the browser cleanup intent before the first irreversible provider mutation.
          revalidate();
          const browserCleanupRequest = browserCleanup.prepare("bot", bot.id);
          try {
            for (const instance of ownedBoatComputers) {
              const removed = await boat.deleteManagedBoat(cfg, managedBoatOwners(), instance.boxId, instance.name);
              if (removed.pending) {
                throw Object.assign(
                  new Error("The cloud computer deletion has started but is still finishing. The bot was kept; retry in a moment"),
                  { status: 409 },
                );
              }
            }
            for (const instance of ownedVpsComputers) {
              await vps.removeManagedVpsComputer(vpsConfigForBot(cfg, bot), managedBoatOwners(), instance.name, instance.name);
            }
            // Invalidate every bot-callable bearer before the first asynchronous teardown step.
            for (const task of store.tasks(bot.id)) revokeInternalCapabilitiesForThread(task.threadId);
            await interruptAllDirectThreads(bot.id);
            for (const task of store.tasks(bot.id)) {
              purgeTurnAttachmentsForThread(task.threadId);
              clearTurnDigestState(task.threadId);
              settleDirectFollowup(directTurnGenerationByThread.get(task.threadId), { ok: false, text: "The bot was deleted while it was working" });
              directTurnGenerationByThread.delete(task.threadId);
              directTurnBots.delete(task.threadId);
            }
            stopScreenPoller(bot.id);
            activeVpsThreads.delete(bot.id);
            lastReply.delete(bot.threadId);
            cancelPeerApprovalsFor(bot.id);
            computerControl.forget(bot.id);
            computerControlRevision.delete(bot.id);
            // Re-check the reviewed receipt at the final durable mutation, so a concurrent profile edit cannot be erased under a stale approval.
            revalidate();
            store.deleteBot(bot.id, setupRequest);
            skillReview.dropBot(bot.id);
            memoryUpkeep.forgetBot(bot.id);
            deps.calendarCalls()!.removeBot(bot.id);
            browserLive.closeForBot(bot.id);
            cacheKeepWarm.cancelBot(bot.id); warmSummaries.forgetBot(bot.id);
            await forgetTemporaryBrowser(bot.id);
            dataSheets.delete(bot.id);
            if (dataEngine.unavailable() === null) await dataEngine.deleteBot(bot.id).catch((error) => console.warn(`data: could not delete ${bot.id}'s database`, error));
          } catch (error) {
            if (browserCleanupRequest) {
              if (store.bot(bot.id)) browserCleanup.abort(browserCleanupRequest);
              else browserCleanup.commit(browserCleanupRequest);
            }
            throw error;
          }
          if (browserCleanupRequest) {
            const committedCleanup = browserCleanup.commit(browserCleanupRequest);
            const acknowledged = await browserCleanup.ensure(committedCleanup);
            requireBrowserCleanupAcknowledged(acknowledged, `Browser data for ${bot.name}`);
          }
          return deletionResponse(200, { ok: true, ...(vpsLeftOn ? { notice: vpsLeftBehindNotice("Deleted", vpsLeftOn, vps.vpsContainerName(bot.id)) } : {}) });
        } finally {
          releaseComputerLifecycle();
          releasePhoneSecretMutation();
        }
  }

  return { deleteBotWithLifecycle };
}
