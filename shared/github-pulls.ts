export type PullState = "open" | "draft" | "merged" | "closed";

export interface PullStatus {
  state: PullState;
  title: string;
  additions: number;
  deletions: number;
}

/** `POST /api/github/pulls` takes `{pulls: string[]}` of these keys and answers `{pulls: Record<key, PullStatus>}`,
 * leaving out each one GitHub does not show to the server's signed-in `gh`. */
export const pullKey = (owner: string, repo: string, number: number): string => `${owner}/${repo}/${number}`.toLowerCase();

/** The most pull requests one request may ask about. */
export const MAX_PULLS = 40;
/** How long an answer stays fresh while the pull request can still change. */
export const PULL_FRESH_MS = 60_000;
