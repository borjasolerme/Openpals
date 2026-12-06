import { safetyFloorOn } from "../safety-floor-gate.ts";
import { decisionRetentionDays } from "../decision-log.ts";
import { avatarImageStatus } from "../avatar-image.ts";
import { savedStepsEnabled } from "../saved-steps/saved-steps.ts";
import * as boat from "../boat.ts";
import { keyHint, keyStatus, nestedKeyStatus, withoutKeyHints } from "../key-hint.ts";
import { secretsSetOutside } from "../server-secrets.ts";
import * as composio from "../composio.ts";
import {
  type AppConfig, autoRecallEnabled, builtInBrowserEnabled, cacheKeepWarmSettings, claudeUserMcpEnabled, mcpCallTimeoutMinutes, openCodeProviderKeys,
  roomMemoryCaptureEnabled, roomTurnTimeoutMinutes, showToolCallsEnabled, skillAuthoringEnabled, skillReviewSteps, threadEventLogMaxBytes,
  threadEventLogRetentionDays, vpsSshAlias,
} from "../config.ts";
import { fleetAvailable, fleetSocketPath } from "../fleet-client.ts";
import { parallelRoomJobsEnabled } from "./room-jobs.ts";
import * as tts from "../tts/index.ts";
import { describeDecider } from "../decider/index.ts";
import { describeHelpers } from "../extractor/index.ts";
import { liveSettingsFor } from "../live-settings.ts";
import { llmThreadTitlesEnabled } from "../thread-title-generate.ts";
import type { createSkillsLibraryHost } from "./skills-library.ts";
import { claudeUserSkillsEnabled } from "../turn-settings.ts";
import { maxConcurrentBotThreads } from "../bot-thread-limits.ts";
import { skillsLibraryEnabled } from "../skill-library.ts";
import { workspaceMembership } from "../hosted-workspace.ts";

export interface ConfigStatusDeps {
  appLanguage(): string | undefined;
  browserEngineSummary: any;
  cfg: AppConfig;
  skillsHost: ReturnType<typeof createSkillsLibraryHost>;
}

export function createConfigStatus(deps: ConfigStatusDeps) {
  const { appLanguage, browserEngineSummary, cfg, skillsHost } = deps;

  function configStatus() {
    // Keys stay write-only: only settings and configured-or-not flags go out.
    const eventLogMaxBytes = threadEventLogMaxBytes(cfg);
    const eventLogRetentionDays = threadEventLogRetentionDays(cfg);
    return {
      xai: keyStatus(cfg.xai?.key),
      mistral: keyStatus(cfg.mistral?.key),
      cerebras: keyStatus(cfg.cerebras?.key),
      groq: keyStatus(cfg.groq?.key), greenference: keyStatus(cfg.greenference?.key),
      meta: keyStatus(cfg.meta?.key), deepseek: keyStatus(cfg.deepseek?.key),
      treg: keyStatus(cfg.treg?.key), postiz: { ...keyStatus(cfg.postiz?.key), ...(cfg.postiz?.url ? { url: cfg.postiz.url } : {}) },
      anthropic: { ...keyStatus(cfg.anthropic?.key), everyClaudeBot: cfg.anthropic?.everyClaudeBot !== false },
      openai: keyStatus(cfg.openai?.key),
      openrouter: keyStatus(cfg.openrouter?.key),
      fleet: { available: fleetAvailable(fleetSocketPath()) },
      budgets: {
        ...(cfg.budgets?.monthlyUsd !== undefined ? { monthlyUsd: cfg.budgets.monthlyUsd } : {}),
        ...(cfg.budgets?.warnAtPercent !== undefined ? { warnAtPercent: cfg.budgets.warnAtPercent } : {}),
      },
      billing: { currency: cfg.billing?.currency ?? "USD", prices: cfg.billing?.prices ?? {} },
      decisions: { retentionDays: decisionRetentionDays(cfg.decisions?.retentionDays) },
      safetyFloor: { enabled: safetyFloorOn() },
      openaiCompat: { ...keyStatus(cfg.openaiCompat?.key), url: cfg.openaiCompat?.url ?? "" },
      composio: {
        ...(composio.configured(cfg) ? keyHint(cfg.composio?.apiKey) : {}),
        configured: composio.configured(cfg),
      },
      box: { ...boat.describeBoatAccount(cfg), ...keyHint(cfg.box?.token) },
      vps: { configured: Boolean(vpsSshAlias(cfg)), sshAlias: vpsSshAlias(cfg) ?? "" },
      opencodeGo: { ...keyStatus(cfg.opencodeGo?.apiKey), providerKeys: Object.keys(openCodeProviderKeys(cfg)) },
      tts: tts.describeVoice(cfg),
      decider: describeDecider(cfg), helpers: describeHelpers(cfg),
      imageGen: avatarImageStatus(cfg), savedKeys: nestedKeyStatus(cfg), secretsOutside: [...secretsSetOutside()],
      live: liveSettingsFor(cfg),
      profile: { name: cfg.profile?.name ?? "", email: cfg.profile?.email ?? "", aboutMe: cfg.profile?.aboutMe ?? "", ...(cfg.profile?.avatarUrl ? { avatarUrl: cfg.profile.avatarUrl } : {}) },
      language: appLanguage() ?? "", computerName: cfg.computerName ?? "",
      rooms: { turnTimeoutMinutes: roomTurnTimeoutMinutes(cfg) },
      mcp: { callTimeoutMinutes: mcpCallTimeoutMinutes(cfg) },
      automaticRecovery: cfg.automaticRecovery ?? { enabled: false },
      cacheKeepWarm: cacheKeepWarmSettings(cfg),
      newBots: cfg.newBots?.effort ? { effort: cfg.newBots.effort } : {},
      threads: {
        maxConcurrentPerBot: maxConcurrentBotThreads(cfg),
        ...(eventLogMaxBytes !== null ? { eventLogMaxBytes } : {}),
        ...(eventLogRetentionDays !== null ? { eventLogRetentionDays } : {}),
      },
      features: {
        skillAuthoring: skillAuthoringEnabled(cfg),
        skillReview: cfg.features?.skillReview === true,
        skillReviewSteps: skillReviewSteps(cfg),
        skillsLibrary: skillsLibraryEnabled(cfg),
        shareLearnedSkills: skillsHost.mode(),
        showToolCalls: showToolCallsEnabled(cfg),
        browser: builtInBrowserEnabled(cfg),
        claudeUserMcp: claudeUserMcpEnabled(cfg),
        claudeUserSkills: claudeUserSkillsEnabled(cfg),
        autoRecall: autoRecallEnabled(cfg),
        roomMemoryCapture: roomMemoryCaptureEnabled(cfg),
        parallelRoomJobs: parallelRoomJobsEnabled(cfg),
        llmThreadTitles: llmThreadTitlesEnabled(cfg), savedSteps: savedStepsEnabled(cfg),
      },
      onboarding: {
        completedAt: cfg.onboarding?.completedAt ?? "",
        version: cfg.onboarding?.version ?? 0,
        reelSeen: cfg.onboarding?.reelSeen === true,
        hintsSeen: cfg.onboarding?.hintsSeen ?? [],
        ...(cfg.onboarding?.firstTurnAt ? { firstTurnAt: cfg.onboarding.firstTurnAt } : {}),
      },
      browserEngine: browserEngineSummary(),
      // partitionId is read-only routing metadata: config PATCH rejects callers that try to choose it.
      browserProfiles: cfg.browserProfiles ?? [],
      signIn: { admins: cfg.signIn?.admins ?? [], members: cfg.signIn?.members ?? [] },
      membership: workspaceMembership(),
    };
  }

  function configForAccess(status: ReturnType<typeof configStatus>, admin: boolean) {
    const profile = status.profile;
    if (admin) return status;
    // Client sessions get configured-or-not only: no SSH alias, email, browser partition id or sign-in list.
    return {
      ...withoutKeyHints(status),
      signIn: { admins: [], members: [] },
      vps: { configured: status.vps.configured, sshAlias: "" },
      opencodeGo: { configured: status.opencodeGo.configured, providerKeys: [] },
      profile: { name: profile.name, email: "", ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}) },
      browserProfiles: status.browserProfiles.map((profile) => Object.fromEntries(Object.entries(profile).filter(([key]) => key !== "partitionId"))),
    };
  }

  return { configStatus, configForAccess };
}
