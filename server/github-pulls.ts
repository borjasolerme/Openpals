import { execFile } from "node:child_process";
import { MAX_PULLS, PULL_FRESH_MS, type PullStatus } from "../shared/github-pulls.ts";
import { augmentedPath } from "./env-path.ts";

const SETTLED_FRESH_MS = 60 * 60_000;
const UNKNOWN_FRESH_MS = 10 * 60_000;
const PAUSE_MS = 2 * 60_000;
const MAX_KEPT = 2_000;
const KEY = /^([a-z\d](?:[a-z\d-]{0,38}))\/([\w.-]{1,100})\/([1-9]\d{0,8})$/;

/** Runs `gh` and resolves with what it printed, or null when it could not run. */
export type RunGh = (args: readonly string[]) => Promise<string | null>;

// gh exits 1 when one of several repositories is hidden, and still prints the answers for the others.
const runGh: RunGh = (args) => new Promise((resolve) => {
  execFile("gh", [...args], {
    env: { ...process.env, PATH: augmentedPath(), GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" },
    timeout: 15_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  }, (_error, stdout) => resolve(stdout || null));
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function statusOf(raw: unknown): PullStatus | null {
  const pull = isRecord(raw) ? raw.pullRequest : undefined;
  if (!isRecord(pull) || typeof pull.title !== "string") return null;
  const state = pull.state === "MERGED" ? "merged" : pull.state === "CLOSED" ? "closed" : pull.state === "OPEN" ? (pull.isDraft === true ? "draft" : "open") : null;
  return state && { state, title: pull.title.slice(0, 300), additions: Number(pull.additions) || 0, deletions: Number(pull.deletions) || 0 };
}

/** GitHub's GraphQL variables carry every name, so nothing a link says becomes part of the query. */
export function pullQuery(keys: readonly string[]): string[] {
  const parts = keys.map((key) => KEY.exec(key)!);
  const declared = parts.map((_, i) => `$o${i}:String!,$r${i}:String!,$n${i}:Int!`).join(",");
  const asked = parts.map((_, i) => `p${i}:repository(owner:$o${i},name:$r${i}){pullRequest(number:$n${i}){title state isDraft additions deletions}}`).join(" ");
  return ["api", "graphql", "--hostname", "github.com", "-f", `query=query(${declared}){${asked}}`,
    ...parts.flatMap(([, owner, repo, number], i) => ["-f", `o${i}=${owner}`, "-f", `r${i}=${repo}`, "-F", `n${i}=${number}`])];
}

/** Reads pull requests through the server's signed-in GitHub CLI; without one, every answer is empty. */
export function createPullReader({ run = runGh, now = Date.now }: { run?: RunGh; now?: () => number } = {}) {
  const kept = new Map<string, { status: PullStatus | null; until: number }>();
  let pausedUntil = 0;

  async function refresh(keys: readonly string[]): Promise<void> {
    const printed = await run(pullQuery(keys));
    let data: unknown;
    try { data = printed ? (JSON.parse(printed) as { data?: unknown }).data : undefined; } catch { data = undefined; }
    if (!isRecord(data)) {
      pausedUntil = now() + PAUSE_MS;
      return;
    }
    for (const [i, key] of keys.entries()) {
      const status = statusOf(data[`p${i}`]);
      const fresh = !status ? UNKNOWN_FRESH_MS : status.state === "merged" || status.state === "closed" ? SETTLED_FRESH_MS : PULL_FRESH_MS;
      kept.delete(key);
      kept.set(key, { status, until: now() + fresh });
    }
    for (const key of kept.keys()) {
      if (kept.size <= MAX_KEPT) break;
      kept.delete(key);
    }
  }

  return async (asked: readonly string[]): Promise<Record<string, PullStatus>> => {
    const keys = [...new Set(asked.map((key) => key.toLowerCase()))].filter((key) => KEY.test(key)).slice(0, MAX_PULLS);
    const due = keys.filter((key) => (kept.get(key)?.until ?? 0) <= now());
    if (due.length && pausedUntil <= now()) await refresh(due);
    return Object.fromEntries(keys.flatMap((key) => {
      const status = kept.get(key)?.status;
      return status ? [[key, status]] : [];
    }));
  };
}
