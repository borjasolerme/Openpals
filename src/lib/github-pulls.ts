import { useEffect, useSyncExternalStore } from "react";
import { MAX_PULLS, PULL_FRESH_MS, pullKey, type PullStatus } from "../../shared/github-pulls";
import { api, ApiError } from "@/state/api";
import type { GithubRef } from "./github-refs";

const GATHER_MS = 40;

type Ask = (keys: readonly string[]) => Promise<Record<string, PullStatus>>;

const askServer: Ask = async (keys) =>
  ((await api("/api/github/pulls", { method: "POST", body: JSON.stringify({ pulls: keys }) })) as { pulls: Record<string, PullStatus> }).pulls;

/** The pull requests on screen: links that appear together are asked about in one request, and asked again once old. */
export function createPullStore(ask: Ask = askServer, now: () => number = Date.now) {
  const known = new Map<string, PullStatus>();
  const askedAt = new Map<string, number>();
  const shown = new Map<string, number>();
  const listeners = new Set<() => void>();
  const waiting = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let refused = false;

  async function send() {
    timer = undefined;
    const keys = [...waiting];
    waiting.clear();
    for (let at = 0; at < keys.length && !refused; at += MAX_PULLS) {
      try {
        for (const [key, status] of Object.entries(await ask(keys.slice(at, at + MAX_PULLS)))) known.set(key, status);
        for (const listener of listeners) listener();
      } catch (error) {
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) refused = true;
      }
    }
  }

  function want(key: string) {
    const settled = known.get(key)?.state === "merged";
    if (refused || settled || now() - (askedAt.get(key) ?? -Infinity) < PULL_FRESH_MS) return;
    askedAt.set(key, now());
    waiting.add(key);
    timer ??= setTimeout(() => void send(), GATHER_MS);
  }

  const refreshShown = () => { for (const key of shown.keys()) want(key); };
  const onVisible = () => { if (document.visibilityState === "visible") refreshShown(); };

  return {
    get: (key: string | null) => key ? known.get(key) : undefined,
    want,
    refreshShown,
    show(key: string) {
      shown.set(key, (shown.get(key) ?? 0) + 1);
      want(key);
      return () => {
        const left = shown.get(key)! - 1;
        if (left) shown.set(key, left);
        else shown.delete(key);
      };
    },
    subscribe(listener: () => void) {
      if (!listeners.size && typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size && typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
      };
    },
  };
}

const pulls = createPullStore();

/** The pull request's state, or undefined while unknown and for any other link. */
export function usePullStatus(github: GithubRef | null | undefined): PullStatus | undefined {
  const key = github?.kind === "pull" && github.number ? pullKey(github.owner, github.repo, github.number) : null;
  useEffect(() => key ? pulls.show(key) : undefined, [key]);
  return useSyncExternalStore(pulls.subscribe, () => pulls.get(key), () => undefined);
}
