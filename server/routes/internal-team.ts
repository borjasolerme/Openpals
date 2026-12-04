import { peerAllowed } from "../peer-roster.ts";
import type { BotRecord } from "../store.ts";
import { libraryTeamRoles } from "../team-library.ts";
import { PASS, type RouteHandler } from "./table.ts";

interface CatalogInstance {
  instanceId: string;
  driverKind: string;
  displayName: string;
  snapshot: { state: string };
  models: unknown;
  capabilities?: { effortLevels?: readonly string[] };
}

const NOT_ACTIVE = "Only an active bot may plan team setup";

/** Only dispatch inside the internal capability gate. What a bot reads before it changes its team. */
export function createInternalTeamRoutes(deps: {
  /** The calling bot as stored now; read again after every wait. */
  bot(): BotRecord | null;
  requireActive(): void;
  bots(): readonly BotRecord[];
  instances(): Promise<readonly CatalogInstance[]>;
  library?: typeof libraryTeamRoles;
}): RouteHandler {
  const active = () => {
    const bot = deps.bot();
    return bot && !bot.hidden ? bot : null;
  };
  return async ({ res, path, method, json }) => {
    if (method !== "GET" || (path !== "/api/internal/team-setup-catalog" && path !== "/api/internal/team-library")) return PASS;
    if (!active()) return json(res, 403, { error: NOT_ACTIVE });
    if (path === "/api/internal/team-library") {
      let teams: Awaited<ReturnType<typeof libraryTeamRoles>>;
      try {
        teams = await (deps.library ?? libraryTeamRoles)();
      } catch {
        return json(res, 502, { error: "The team library can't be reached right now. Build the team from what the person asked." });
      }
      deps.requireActive();
      return active() ? json(res, 200, { teams }) : json(res, 403, { error: NOT_ACTIVE });
    }
    const instances = await deps.instances();
    deps.requireActive();
    const current = active();
    if (!current) return json(res, 403, { error: NOT_ACTIVE });
    return json(res, 200, {
      bots: deps.bots().filter((bot) => !bot.hidden && (bot.id === current.id || peerAllowed(current, bot)))
        .map((bot) => ({ id: bot.id, name: bot.name, title: bot.title, modelSelection: bot.modelSelection })),
      instances: instances.map((instance) => ({ instanceId: instance.instanceId, driverKind: instance.driverKind, displayName: instance.displayName,
        state: instance.snapshot.state, models: instance.models, effortLevels: instance.capabilities?.effortLevels ?? [] })),
      scope: "Bot model defaults apply to groups and new threads; existing threads retain their models. Requested team setup applies immediately, and the person can undo it.",
    });
  };
}
