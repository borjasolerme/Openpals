import { z } from "zod";
import type { VisibleSet } from "../bot-visibility.ts";
import { arrangePins, type PinStore } from "../pins.ts";
import type { RequestAuth } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface PinRouteDeps {
  store: PinStore;
  /** The same filter the GET /api/bots listing applies to this caller. */
  visibleFor(auth: RequestAuth): VisibleSet;
}

const IDS = z.array(z.string().min(1)).max(500);
const BODY = z.object({ pinned: IDS, unpinned: IDS.default([]) }).strict()
  .refine(({ pinned, unpinned }) => new Set([...pinned, ...unpinned]).size === pinned.length + unpinned.length);

/** PUT /api/pins {pinned, unpinned?}: which bots and rooms are pinned and in what order, as one change. */
export function createPinRoutes({ store, visibleFor }: PinRouteDeps): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/pins" || method !== "PUT") return PASS;
    const parsed = BODY.safeParse(await readBody(req));
    if (!parsed.success) return json(res, 400, { error: "pinned and unpinned must be arrays of distinct bot or group ids" });
    const { pinned, unpinned } = parsed.data;
    const visible = visibleFor(auth);
    // A hidden conversation gets the same answer as a missing one, so the id list cannot probe the fleet.
    const shown = (id: string) => (store.bot(id) ? visible.bot(id) : Boolean(store.group(id)) && visible.group(id));
    const unknown = [...pinned, ...unpinned].find((id) => !shown(id));
    if (unknown !== undefined) return json(res, 400, { error: `unknown bot or group: ${unknown}` });
    return json(res, 200, { pinned: arrangePins(store, pinned, unpinned).filter(shown) });
  };
}
