// The events a connected app can start an automation with, for the "New automation" form. Admin scope: the listing
// reads the person's Composio project.
import type { AppEventTriggerType } from "../../shared/app-events.ts";
import type { ComposioTriggerApi } from "../composio-triggers.ts";
import type { StreamState } from "../composio-realtime.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface AppEventRouteDeps {
  api(): ComposioTriggerApi | null;
  streamState(): StreamState;
}

const TOOLKIT = /^[a-z0-9][a-z0-9_]{0,63}$/;
const CACHE_MS = 10 * 60_000;

export function createAppEventRoutes(deps: AppEventRouteDeps): RouteHandler {
  const cache = new Map<string, { at: number; types: AppEventTriggerType[] }>();
  return async ({ res, path, method, url, json }: RouteContext) => {
    if (path === "/api/app-events/status" && method === "GET") {
      return json(res, 200, { configured: Boolean(deps.api()), stream: deps.streamState() });
    }
    if (path !== "/api/app-events/triggers" || method !== "GET") return PASS;
    const toolkit = (url.searchParams.get("toolkit") ?? "").trim().toLowerCase();
    if (!TOOLKIT.test(toolkit)) return json(res, 400, { error: "Choose a connected app, for example ?toolkit=github" });
    const api = deps.api();
    if (!api) return json(res, 409, { error: "Connected apps are not set up: add a Composio API key in Settings → API keys" });
    const cached = cache.get(toolkit);
    if (cached && Date.now() - cached.at < CACHE_MS) return json(res, 200, { triggers: cached.types });
    try {
      const types = await api.listTypes(toolkit);
      cache.set(toolkit, { at: Date.now(), types });
      return json(res, 200, { triggers: types });
    } catch (error) {
      return json(res, 502, { error: error instanceof Error ? error.message.slice(0, 300) : "Composio did not answer" });
    }
  };
}
