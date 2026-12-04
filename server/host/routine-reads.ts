// What a routine with checks reads from connected apps before any AI turn, and the read-and-draft fence its runs work
// inside. Never on a hosted team workspace.
import { connectorAccessDecision } from "../../shared/connector-scopes.ts";
import type { RuntimeEvent } from "../../shared/runtime-events.ts";
import type { AppConfig } from "../config.ts";
import { createConnectedReads, READ_APPS, type ReadApp } from "../connected-reads.ts";
import { evaluateConnectorTools } from "../connector-verdict.ts";
import type { ProviderAdapter } from "../contracts.ts";
import type { DecisionRow } from "../decision-log.ts";
import { createReadAndDraft } from "../read-and-draft.ts";
import type { RoutineChecks, RoutineManager, RoutineRun } from "../routines.ts";
import type { Store } from "../store.ts";
import { createRoutineChecks } from "./routine-checks.ts";

/** The engines whose every tool use outside a run's allowlist reaches OpenMausBot's answerer and is refused there. */
const FENCED_ENGINES = new Set(["claudeAgent"]);
const READ_SLUG: Record<ReadApp, string> = { gmail: "GMAIL_FETCH_EMAILS", googlecalendar: "GOOGLECALENDAR_EVENTS_LIST" };

type RequestOpened = Extract<RuntimeEvent, { type: "request.opened" }>;

export interface RoutineReadsDeps {
  store: Store;
  cfg: AppConfig;
  composio: {
    configured(cfg: AppConfig): boolean;
    connectedServices(cfg: AppConfig): Promise<Record<string, { connected: boolean; accounts?: ReadonlyArray<{ id: string; status: string }> }>>;
    relayMcp(cfg: AppConfig, payload: never, transportSessionId?: string, beforeSend?: () => void, signal?: AbortSignal): Promise<{ status: number; bytes: Uint8Array; transportSessionId?: string }>;
  };
  registry: { get(instanceId: string): { driverKind: string; adapter: ProviderAdapter } | null | undefined };
  dataDir: string;
  /** A hosted team workspace. */
  team: boolean;
  routines(): RoutineManager | null;
  timeZone(): string | undefined;
  decide(row: Omit<DecisionRow, "at">): void;
  stale(event: RequestOpened): boolean;
  release(threadId: string): void;
}

export function createRoutineReads(deps: RoutineReadsDeps) {
  const { store, cfg, composio } = deps;
  const reads = createConnectedReads({
    connected: async () => {
      if (!composio.configured(cfg)) return null;
      const services = await composio.connectedServices(cfg);
      return Object.fromEntries(READ_APPS.map((app) => [app, services[app]?.connected === true])) as Record<ReadApp, boolean>;
    },
    // Several accounts of one app: read the newest active one, as Composio refuses a read that names none.
    accounts: async () => {
      const services = await composio.connectedServices(cfg);
      return Object.fromEntries(READ_APPS.flatMap((app) => {
        const active = (services[app]?.accounts ?? []).filter((one) => /^active$/i.test(one.status));
        return active.length > 1 ? [[app, active[0]!.id]] : [];
      }));
    },
    relay: (payload, session, signal) => composio.relayMcp(cfg, payload as never, session, undefined, signal),
  });

  /** Connected apps are on for this bot, and its own app switches and tool grants let it read this app. */
  function mayRead(botId: string, app: ReadApp): boolean {
    const bot = store.bot(botId);
    if (!bot || bot.composio === false || !composio.configured(cfg)) return false;
    const slug = READ_SLUG[app];
    return connectorAccessDecision(bot.connectorScopes, [{ slug }], [...READ_APPS]).ok && evaluateConnectorTools([slug], bot.connectorTools, [...READ_APPS]).allowed;
  }
  const fenced = (botId: string): boolean => {
    const bot = store.bot(botId);
    return Boolean(bot && FENCED_ENGINES.has(deps.registry.get(bot.modelSelection.instanceId)?.driverKind ?? ""));
  };
  const runs = (): RoutineRun[] => [...(deps.routines()?.listRuns() ?? [])].reverse();

  const checks = createRoutineChecks({ dataDir: deps.dataDir, reads, mayRead, fenced, runs, timeZone: deps.timeZone });
  const routineChecks: RoutineChecks = {
    check: (routine, context) => (deps.team ? Promise.resolve({}) : checks.check(routine, context)),
    release: checks.release,
    settled: checks.settled,
  };
  const fence = createReadAndDraft({
    runFor: (threadId) => deps.routines()?.runForThread(threadId) ?? null,
    adapter: (instanceId) => deps.registry.get(instanceId)?.adapter,
    stale: deps.stale, decide: deps.decide, release: deps.release,
    mayDraft: checks.mayDraft, drafted: checks.drafted,
  });
  return { checks: routineChecks, fence };
}
