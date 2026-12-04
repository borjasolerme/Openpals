// Composio triggers, reached with the person's own project key (REST v3.1, Dec 2026):
// https://docs.composio.dev/docs/setting-up-triggers/creating-triggers
// https://docs.composio.dev/docs/setting-up-triggers/managing-triggers
// Events reach this server over Composio's realtime channel, the one its SDK's `triggers.subscribe()` opens (a Pusher
// private channel `private-<project>_triggers`, authorized by the SDK's internal endpoints under /api/v3/internal/sdk/
// realtime). No public address is needed; those internal endpoints are not part of the documented REST API.
import { z } from "zod";

import { triggerFields, triggerLabel, type AppEventConfigValue, type AppEventTriggerType } from "../shared/app-events.ts";
import type { AppConfig } from "./config.ts";
import { apiBase, canonicalToolkitSlug, projectHeaders, responseError } from "./composio-project.ts";
import { ensureProjectSession, projectApiKey } from "./composio-session.ts";

export interface RealtimeCredentials {
  projectId: string;
  pusherKey: string;
  pusherCluster: string;
}

/** What Openpals asks of Composio about triggers. A fake stands in for it in tests. */
export interface ComposioTriggerApi {
  listTypes(toolkit: string): Promise<AppEventTriggerType[]>;
  upsert(input: { slug: string; accountId?: string; config: Record<string, AppEventConfigValue> }): Promise<{ triggerId: string }>;
  setEnabled(triggerId: string, enabled: boolean): Promise<void>;
  /** Resolves when the trigger is gone, including when Composio no longer knows it. */
  remove(triggerId: string): Promise<void>;
  realtimeCredentials(): Promise<RealtimeCredentials>;
  /** The Pusher channel signature for this socket. */
  authorizeChannel(socketId: string, channel: string): Promise<string>;
}

const triggerTypeSchema = z.object({
  slug: z.string(),
  name: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  toolkit: z.object({ slug: z.string().optional() }).nullable().optional(),
  config: z.unknown().optional(),
});
const triggerTypesPageSchema = z.object({ items: z.array(triggerTypeSchema).optional(), next_cursor: z.string().nullable().optional() });
const upsertSchema = z.object({ trigger_id: z.string().min(1).optional(), triggerId: z.string().min(1).optional(), id: z.string().min(1).optional() });
const credentialsSchema = z.object({ project_id: z.string().min(1), pusher_key: z.string().min(1), pusher_cluster: z.string().min(1) });
const channelAuthSchema = z.object({ auth: z.string().min(1) });

const MAX_TYPE_PAGES = 5;
const TIMEOUT_MS = 15_000;
const TRIGGER_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

function realtimeBase(): string {
  return `${new URL(apiBase()).origin}/api/v3/internal/sdk/realtime`;
}

function triggerId(value: string): string {
  if (!TRIGGER_ID.test(value)) throw new Error("Composio returned an unreadable trigger id");
  return value;
}

export function composioTriggerApi(cfg: AppConfig): ComposioTriggerApi | null {
  const apiKey = projectApiKey(cfg);
  if (!apiKey) return null;
  const call = async (path: string, init: RequestInit = {}, what = "Composio triggers"): Promise<Response> => {
    const res = await fetch(path, { ...init, headers: init.headers ?? projectHeaders(apiKey, init.body !== undefined), signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw Object.assign(new Error(`${what}: ${await responseError(res, `HTTP ${res.status}`)}`), { status: res.status });
    return res;
  };
  return {
    async listTypes(toolkit) {
      const slug = canonicalToolkitSlug(toolkit);
      const types: AppEventTriggerType[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_TYPE_PAGES; page += 1) {
        const params = new URLSearchParams({ toolkit_slugs: slug, limit: "100" });
        if (cursor) params.set("cursor", cursor);
        const body = triggerTypesPageSchema.parse(await (await call(`${apiBase()}/triggers_types?${params}`)).json());
        for (const item of body.items ?? []) {
          const name = item.name?.trim() || triggerLabel(item.slug, slug);
          types.push({
            slug: item.slug.toUpperCase(), toolkit: canonicalToolkitSlug(item.toolkit?.slug ?? slug), name,
            ...(item.description?.trim() ? { description: item.description.trim().slice(0, 400) } : {}),
            fields: triggerFields(item.config),
          });
        }
        const next = body.next_cursor ?? undefined;
        if (!next || next === cursor) break;
        cursor = next;
      }
      return types.sort((left, right) => left.name.localeCompare(right.name));
    },
    async upsert({ slug, accountId, config }) {
      const session = await ensureProjectSession(cfg);
      const userId = session.config?.user_id ?? cfg.composio?.userId;
      if (!userId) throw new Error("Connect an app first: Composio has no Openpals user for this project yet");
      const res = await call(`${apiBase()}/trigger_instances/${encodeURIComponent(slug)}/upsert`, {
        method: "POST",
        body: JSON.stringify({ user_id: userId, trigger_config: config, ...(accountId ? { connected_account_id: accountId } : {}) }),
      }, `Composio could not set up ${slug}`);
      const body = upsertSchema.parse(await res.json());
      return { triggerId: triggerId(body.trigger_id ?? body.triggerId ?? body.id ?? "") };
    },
    async setEnabled(id, enabled) {
      await call(`${apiBase()}/trigger_instances/manage/${encodeURIComponent(triggerId(id))}`, {
        method: "PATCH", body: JSON.stringify({ status: enabled ? "enable" : "disable" }),
      }, `Composio could not ${enabled ? "turn on" : "pause"} the trigger`);
    },
    async remove(id) {
      try {
        await call(`${apiBase()}/trigger_instances/manage/${encodeURIComponent(triggerId(id))}`, { method: "DELETE" }, "Composio could not delete the trigger");
      } catch (error) {
        if ((error as { status?: number }).status !== 404) throw error;
      }
    },
    async realtimeCredentials() {
      const body = credentialsSchema.parse(await (await call(`${realtimeBase()}/credentials`, {}, "Composio realtime")).json());
      return { projectId: body.project_id, pusherKey: body.pusher_key, pusherCluster: body.pusher_cluster };
    },
    async authorizeChannel(socketId, channel) {
      const headers = projectHeaders(apiKey);
      headers.set("content-type", "application/x-www-form-urlencoded");
      const res = await call(`${realtimeBase()}/auth`, {
        method: "POST", headers, body: new URLSearchParams({ socket_id: socketId, channel_name: channel }).toString(),
      }, "Composio realtime");
      return channelAuthSchema.parse(await res.json()).auth;
    },
  };
}
