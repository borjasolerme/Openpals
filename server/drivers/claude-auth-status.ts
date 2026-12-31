// What `claude auth status --json` says about the account a Claude instance runs on.
import type { ProviderSnapshot } from "../contracts.ts";
import { execCli } from "../procs.ts";

export const CLAUDE_LOGIN_OVER = "Claude's sign-in has expired. Sign in again.";

interface AuthStatus {
  authenticated?: boolean;
  account?: ProviderSnapshot["account"];
  /** When the stored login ends for good. */
  signInEndsAt?: string;
}

/** Claude Code (2.1.358) keeps reporting `loggedIn: true` for a stored claude.ai login that Anthropic no longer accepts.
 * Such a login reads as signed out until another one replaces it, or a turn on it works. */
export class ClaudeStoredLogin {
  /** The last status named no login, so a refused turn says nothing about the next one. */
  private absent = false;
  private refused = false;
  private ended = false;
  private worksPastEnd = false;
  private seen: { endsAt?: string; email?: string } = {};

  get rejected(): boolean { return this.refused || this.ended; }

  refuse(): void { this.refused = !this.absent; }

  /** A turn on it worked. The access token of a login past its end works until it runs out. */
  worked(): void {
    this.worksPastEnd = this.ended;
    this.refused = this.ended = false;
  }

  replaced(): void {
    this.absent = this.refused = this.ended = this.worksPastEnd = false;
    this.seen = {};
  }

  read({ signInEndsAt, ...status }: AuthStatus, now = Date.now()): Pick<ProviderSnapshot, "authenticated" | "account" | "reason"> {
    if (status.authenticated === false) {
      this.replaced();
      this.absent = true;
    }
    if (status.authenticated !== true) return status;
    this.absent = false;
    const email = status.account?.email?.toLowerCase();
    const differs = (before?: string, after?: string) => before !== undefined && after !== undefined && before !== after;
    if (differs(this.seen.endsAt, signInEndsAt) || differs(this.seen.email, email)) this.replaced();
    this.seen = { endsAt: signInEndsAt ?? this.seen.endsAt, email: email ?? this.seen.email };
    this.ended = !this.worksPastEnd && this.seen.endsAt !== undefined && Date.parse(this.seen.endsAt) <= now;
    return this.rejected ? { authenticated: false, reason: CLAUDE_LOGIN_OVER } : status;
  }
}

/** Whether `claude` is signed in, per the CLI's own `auth status`: credential storage varies by
 * platform (Keychain, a JSON file) and presence checks accept stale credentials. Only `loggedIn: false`
 * means signed out. A check that timed out (a Keychain prompt left open) or gave no readable status
 * says nothing, so `authenticated` is left out. */
export function claudeAuthStatus(
  cli: string,
  env: NodeJS.ProcessEnv,
  run: typeof execCli = execCli,
): Promise<AuthStatus> {
  return new Promise((resolve) => {
    run(cli, ["auth", "status", "--json"], { timeout: 8000, maxBuffer: 65_536, env }, (error, stdout) => {
      if ((error as { killed?: boolean } | null)?.killed) return resolve({});
      try {
        const status: unknown = JSON.parse(stdout);
        const loggedIn = status && typeof status === "object" && "loggedIn" in status ? status.loggedIn : undefined;
        if (loggedIn !== true) return resolve(loggedIn === false ? { authenticated: false } : {});
        const identity = status as { email?: unknown; orgName?: unknown; authMethod?: unknown; loginExpiresAt?: unknown };
        const boundedText = (value: unknown, max: number): string | undefined =>
          typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\p{Cc}\p{Cf}]/u.test(value)
            ? value.trim() : undefined;
        const candidateEmail = boundedText(identity.email, 254);
        const email = candidateEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail) ? candidateEmail : undefined;
        const organization = boundedText(identity.orgName, 160);
        const account = {
          ...(email ? { email } : {}),
          ...(organization ? { organization } : {}),
          ...(identity.authMethod === "api_key" ? { method: "api-key" as const } : {}),
        };
        // Claude Code 2.1.332 names when the stored claude.ai login ends for good, or null.
        const signInEndsAt = typeof identity.loginExpiresAt === "string" && Number.isFinite(Date.parse(identity.loginExpiresAt))
          ? new Date(identity.loginExpiresAt).toISOString() : undefined;
        resolve({ authenticated: true, ...(Object.keys(account).length ? { account } : {}), ...(signInEndsAt ? { signInEndsAt } : {}) });
      } catch {
        resolve({});
      }
    });
  });
}

export async function claudeSignedIn(
  cli: string,
  env: NodeJS.ProcessEnv,
  run: typeof execCli = execCli,
): Promise<boolean> {
  return (await claudeAuthStatus(cli, env, run)).authenticated === true;
}
