import type { AppConfig } from "../config.ts";
import type { Reactor } from "../reactions.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { SessionRegistry } from "../sessions.ts";
import { clearSessionCookie, requestOrigin } from "../request-auth.ts";
import { environmentDescriptor } from "../environment.ts";
import { formatPairingCode, pairingRequest } from "../sessions.ts";
import { phonePairingLink } from "../../shared/pairing-link.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface AuthRouteDeps {
  DESKTOP_MANAGED: boolean;
  ENVIRONMENT_ID: string;
  HOSTED_WORKSPACE: boolean;
  SESSION_COOKIE: string;
  cfg: AppConfig;
  publicUrl(): string | null;
  reactorFor(auth: RequestAuth): Reactor;
  sessions: SessionRegistry;
}

export function createAuthRoutes(deps: AuthRouteDeps): RouteHandler {
  const { DESKTOP_MANAGED, ENVIRONMENT_ID, HOSTED_WORKSPACE, SESSION_COOKIE, cfg, publicUrl, reactorFor, sessions } = deps;
  return async ({ req, res, path, method, auth, json, readBody }) => {
    let m: RegExpMatchArray | null = null;
    if (method === "GET" && path === "/api/auth/session") {
      return json(
        res,
        200,
        auth.kind === "loopback"
          ? { kind: "loopback", scopes: auth.scopes, environmentId: ENVIRONMENT_ID, ...(auth.trust ? { trust: auth.trust } : {}) }
          : {
              kind: "session",
              id: auth.session.id,
              label: auth.session.label,
              scopes: auth.scopes,
              expiresAt: auth.session.expiresAt,
              via: auth.via,
              environmentId: ENVIRONMENT_ID,
              ...(auth.session.email ? { email: auth.session.email } : {}),
              ...(HOSTED_WORKSPACE ? { hosted: true } : {}),
              ...(reactorFor(auth).by !== "user" ? { reactor: reactorFor(auth).by } : {}),
            },
      );
    }
    if (method === "POST" && path === "/api/auth/stream-ticket") {
      if (auth.kind === "loopback") return json(res, 200, { ticket: null, reason: "loopback needs no ticket" });
      return json(res, 200, sessions.issueStreamTicket(auth.session.id));
    }
    if (method === "POST" && path === "/api/auth/logout") {
      if (auth.kind === "session") sessions.revoke(auth.session.id);
      res.setHeader("set-cookie", clearSessionCookie(SESSION_COOKIE));
      return json(res, 200, { ok: true });
    }
    if (method === "POST" && path === "/api/auth/pairing") {
      const body = await readBody(req);
      // A session revoked while a slow client sends the body must not mint a replacement session.
      if (auth.kind === "session" && !sessions.isLive(auth.session.id)) {
        return json(res, 401, { error: "Your session ended. Sign in again before creating a pairing code." });
      }
      const requested = pairingRequest(body);
      if ("error" in requested) return json(res, 400, requested);
      let opened: ReturnType<typeof sessions.openPairing>;
      try {
        opened = sessions.openPairing(requested);
      } catch (error) {
        if ((error as { code?: unknown }).code === "cloud_personal") return json(res, 403, { error: (error as Error).message, code: "cloud_personal" });
        throw error;
      }
      const origin = requestOrigin(req);
      const base = publicUrl() ?? (auth.kind === "session" && origin ? origin : null);
      const code = formatPairingCode(opened.code);
      // `inviteUrl` is the custom scheme the native companion scanners accept; they cannot take a typed code.
      const serverName = cfg.computerName || environmentDescriptor({ environmentId: ENVIRONMENT_ID, desktopManaged: DESKTOP_MANAGED }).label;
      // A lending link opens nothing on a phone, and tells the app that takes it to lend the computer it runs on.
      const lend = requested.scopes?.includes("lend") === true;
      const invite = base && !lend ? phonePairingLink({ address: base, token: opened.credential, name: serverName }) : null;
      return json(res, 200, {
        id: opened.id,
        code,
        credential: opened.credential,
        expiresAt: opened.expiresAt,
        url: base ? `${base}/pair#code=${code}${lend ? "&lend=1" : ""}` : null,
        inviteUrl: invite,
        serverName,
        hint: base
          ? null
          : "this server has no public address to put in a link: set OPENPALS_PUBLIC_URL, or open /pair on the address you use and type the code",
      });
    }
    if (method === "GET" && path === "/api/auth/pairing") return json(res, 200, { pairings: sessions.openPairings(), publicUrl: publicUrl() });
    m = path.match(/^\/api\/auth\/pairing\/([\w-]+)$/);
    if (m && method === "DELETE") {
      const cancelled = sessions.cancelPairing(m[1]);
      return json(res, cancelled ? 200 : 404, cancelled ? { ok: true } : { error: "no such pairing code" });
    }
    if (method === "GET" && path === "/api/auth/sessions") {
      return json(res, 200, { sessions: sessions.list(), current: auth.kind === "session" ? auth.session.id : null });
    }
    m = path.match(/^\/api\/auth\/sessions\/([\w-]+)$/);
    if (m && method === "DELETE") {
      const revoked = sessions.revoke(m[1]);
      if (auth.kind === "session" && auth.session.id === m[1]) res.setHeader("set-cookie", clearSessionCookie(SESSION_COOKIE));
      return json(res, revoked ? 200 : 404, revoked ? { ok: true } : { error: "no such session" });
    }
    return PASS;
  };
}
