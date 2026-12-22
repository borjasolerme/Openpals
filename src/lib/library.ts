import { useCallback, useEffect, useState } from "react";
import type { LibraryItem, LibraryState } from "../../shared/library";
import { stageKind } from "@/lib/file-stage";
import { api } from "@/state/api";

export type LibraryKind = "media" | "file" | "app";
export type LibraryFilter = "all" | "starred" | LibraryKind;
export type LibraryPeriod = "starred" | "today" | "week" | "older";

const MEDIA = new Set(["image", "video", "audio"]);
const WEEK_DAYS = 7;

export function libraryKind(item: Pick<LibraryItem, "kind" | "path" | "name">): LibraryKind {
  if (item.kind === "app") return "app";
  const kind = stageKind({ path: item.path ?? item.name, name: item.name });
  return kind && MEDIA.has(kind) ? "media" : "file";
}

/** The filters worth showing: none while everything is of one kind and nothing is starred. */
export function libraryFilters(items: readonly LibraryItem[]): LibraryFilter[] {
  const kinds = new Set(items.map(libraryKind));
  const starred = items.some((item) => item.starred);
  if (kinds.size < 2 && !starred) return [];
  return ["all", ...(starred ? ["starred" as const] : []), ...(["media", "file", "app"] as const).filter((kind) => kinds.has(kind))];
}

export function matchingLibrary(items: readonly LibraryItem[], filter: LibraryFilter, query: string): LibraryItem[] {
  const words = query.trim().toLocaleLowerCase();
  return items.filter((item) =>
    (filter === "all" || (filter === "starred" ? item.starred : libraryKind(item) === filter)) &&
    (!words || item.name.toLocaleLowerCase().includes(words)));
}

export function libraryPeriods(items: readonly LibraryItem[], now = Date.now()): Array<{ period: LibraryPeriod; items: LibraryItem[] }> {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const week = new Date(today);
  week.setDate(week.getDate() - WEEK_DAYS);
  const groups: Record<LibraryPeriod, LibraryItem[]> = { starred: [], today: [], week: [], older: [] };
  for (const item of items) groups[item.starred ? "starred" : item.at >= today ? "today" : item.at >= week.getTime() ? "week" : "older"].push(item);
  return (Object.keys(groups) as LibraryPeriod[]).flatMap((period) => (groups[period].length ? [{ period, items: groups[period] }] : []));
}

export interface LibraryOwner { kind: "bots" | "groups"; id: string }

export interface Library {
  /** Null until the first answer. */
  items: LibraryItem[] | null;
  failed: boolean;
  star(item: LibraryItem, starred: boolean): Promise<void>;
}

/** Everything made in a bot's or a group's conversations; asked for again whenever `version` changes. */
export function useLibrary({ kind, id }: LibraryOwner, version: string): Library {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const path = `/api/${kind}/${id}/library`;

  useEffect(() => {
    const request = new AbortController();
    api<LibraryState>(path, { signal: request.signal }).then(
      (library) => { setItems(library.items); setFailed(false); },
      () => { if (!request.signal.aborted) setFailed(true); },
    );
    return () => request.abort();
  }, [path, version]);

  const star = useCallback(async (item: LibraryItem, starred: boolean) => {
    const mark = (on: boolean) => setItems((current) => current && current.map(({ starred: _was, ...other }) =>
      (other.key === item.key ? on : _was) ? { ...other, starred: true as const } : other));
    mark(starred);
    try {
      await api(`${path}/star`, { method: "PUT", body: JSON.stringify({ key: item.key, starred }) });
    } catch (error) {
      mark(!starred);
      throw error;
    }
  }, [path]);

  return { items, failed, star };
}
