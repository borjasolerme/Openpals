import { useEffect, useState } from "react";
import type { SearchHit } from "@/lib/search-hit";
import { api } from "@/state/store";

export interface MessageSearch {
  /** What was last found; the hits of the search before stay until the new ones come. */
  hits: SearchHit[];
  /** The hits are those of the text and limit asked for now. */
  settled: boolean;
  failed: boolean;
}

const NOTHING: MessageSearch = { hits: [], settled: true, failed: false };
const NEVER_ASKED = { request: "", hits: [] as SearchHit[], failed: false };

/** Searches every message for `query`, `delay` ms after it stops changing; an empty one finds nothing. */
export function useMessageSearch(query: string, limit: number, delay: number): MessageSearch {
  const [found, setFound] = useState(NEVER_ASKED);
  const request = query && `${limit} ${query}`;
  useEffect(() => {
    if (!query) return setFound(NEVER_ASKED);
    let alive = true;
    const timer = setTimeout(() => {
      api<{ hits?: SearchHit[] }>(`/api/search?q=${encodeURIComponent(query)}&limit=${limit}`).then(
        ({ hits }) => { if (alive) setFound({ request, hits: hits ?? [], failed: false }); },
        () => { if (alive) setFound({ request, hits: [], failed: true }); },
      );
    }, delay);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, limit, delay]);
  if (!request) return NOTHING;
  const settled = found.request === request;
  return { hits: found.hits, settled, failed: settled && found.failed };
}
