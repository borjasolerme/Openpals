import type { AppConfig } from "../config.ts";
import type { SessionRegistry } from "../sessions.ts";
import { saveConfig } from "../config.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface CustomDomainRouteDeps {
  DESKTOP_MANAGED: boolean;
  cfg: AppConfig;
  customDomainStatus(): { customDomain: string | null; publicUrl: string | null; fallbackUrl: string | null; supported: boolean; appPort: number; webhookPort: number; serverIpv4: string | null; };
  customDomainVerifier: { challenge(token: string): { environmentId: string; proof: string; } | null; verify(raw: string): Promise<{ origin: string; verifiedAt: string; }>; };
  sessions: SessionRegistry;
}

export function createCustomDomainRoutes(deps: CustomDomainRouteDeps): RouteHandler {
  const { DESKTOP_MANAGED, cfg, customDomainStatus, customDomainVerifier, sessions } = deps;
  let customDomainRevision = 0;
  return async ({ req, res, path, method, auth, json, readBody }) => {
    // Admin-only by request-auth's default deny; only future pairing links change.
    if (path === "/api/settings/custom-domain") {
      res.setHeader("cache-control", "no-store");
      if (method === "GET") return json(res, 200, customDomainStatus());
      if (method === "POST" || method === "DELETE") {
        if (DESKTOP_MANAGED) return json(res, 409, { error: "Custom domains are configured on a self-hosted Openpals server, not the desktop companion." });
        if (!/^application\/json\b/i.test(String(req.headers["content-type"] ?? ""))) {
          return json(res, 415, { error: "content-type must be application/json" });
        }
        if (method === "DELETE") {
          saveConfig({ customDomain: "" });
          cfg.customDomain = "";
          customDomainRevision++;
          return json(res, 200, customDomainStatus());
        }
        const body = await readBody(req, 4096);
        if (typeof body?.domain !== "string") return json(res, 400, { error: "Enter your domain name." });
        const revision = customDomainRevision;
        const verified = await customDomainVerifier.verify(body.domain);
        if (auth.kind === "session" && !sessions.isLive(auth.session.id)) {
          return json(res, 401, { error: "Your session ended. Sign in again before connecting a domain." });
        }
        if (revision !== customDomainRevision) return json(res, 409, { error: "Domain settings changed during verification. Try again." });
        saveConfig({ customDomain: verified.origin });
        cfg.customDomain = verified.origin;
        customDomainRevision++;
        return json(res, 200, customDomainStatus());
      }
    }
    return PASS;
  };
}
