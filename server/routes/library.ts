import { z } from "zod";
import type { LibraryState, LibraryStarRequest } from "../../shared/library.ts";
import type { VisibleSet } from "../bot-visibility.ts";
import { libraryStars, setLibraryStar } from "../library-stars.ts";
import { libraryItems } from "../message-db.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface LibraryRouteDeps {
  store: Pick<Store, "bot" | "group">;
  visibleFor(auth: RequestAuth): VisibleSet;
}

const PATH = /^\/api\/(bots|groups)\/([\w-]+)\/library(\/star)?$/;
const STAR: z.ZodType<LibraryStarRequest> = z.object({ key: z.string().min(1).max(4_096), starred: z.boolean() }).strict();

/** GET …/library: what was made there. PUT …/library/star {key, starred}: keeps one thing at the top. */
export function createLibraryRoutes({ store, visibleFor }: LibraryRouteDeps): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    const [, owners, id, star] = path.match(PATH) ?? [];
    if (!id || method !== (star ? "PUT" : "GET")) return PASS;
    const owner = owners === "bots" ? store.bot(id) : store.group(id);
    const shown = () => {
      const visible = visibleFor(auth);
      return owner && (owners === "bots" ? visible.bot(id) : visible.group(id)) ? visible : null;
    };
    const visible = shown();
    if (!owner || !visible) return json(res, 404, { error: owners === "bots" ? "no such bot" : "no such group" });
    if (star) {
      const parsed = STAR.safeParse(await readBody(req));
      if (!parsed.success) return json(res, 400, { error: "key and starred are required" });
      setLibraryStar(id, parsed.data.key, parsed.data.starred);
      return json(res, 200, parsed.data);
    }
    const threadIds = [...new Set([owner, ...(owner.tasks ?? [])].map(({ threadId }) => threadId))].filter((threadId) => visible.thread(threadId));
    const items = await libraryItems(threadIds);
    // A scan may outlive a change to who sees this: look again after it.
    const still = shown();
    if (!still) return json(res, 404, { error: "no such conversation" });
    const stars = libraryStars(id);
    return json(res, 200, {
      items: items.flatMap((item) => still.thread(item.threadId) ? [stars.has(item.key) ? { ...item, starred: true as const } : item] : []),
    } satisfies LibraryState);
  };
}
