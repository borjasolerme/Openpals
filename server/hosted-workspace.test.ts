import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { hostedWorkspaceConfiguration, hostedWorkspaceConfigured } from "./hosted-workspace.ts";
import { SessionRegistry } from "./sessions.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("a hosted workspace", () => {
  it("is hosted only when opted in, and a partial configuration counts as hosted", () => {
    expect(hostedWorkspaceConfigured({})).toBe(false);
    expect(hostedWorkspaceConfigured({ OPENPALS_PUBLIC_URL: "https://legacy.example.test" })).toBe(false);
    expect(hostedWorkspaceConfigured({ OPENPALS_ADMIN_URL: "" })).toBe(true);
    expect(hostedWorkspaceConfigured({ OPENPALS_ADMIN_WORKSPACE: "acme" })).toBe(true);
    expect(hostedWorkspaceConfigured({ OPENPALS_ADMIN_MEMBERSHIP: "portal" })).toBe(true);
  });
  it("requires complete valid hosted configuration before opting into portal membership", () => {
    const env = { OPENPALS_ADMIN_URL: "https://admin.example.test", OPENPALS_ADMIN_WORKSPACE: "acme", OPENPALS_PUBLIC_URL: "https://acme.example.test" };
    expect(hostedWorkspaceConfiguration(env)?.portalMembership).toBe(false);
    expect(hostedWorkspaceConfiguration({ ...env, OPENPALS_ADMIN_MEMBERSHIP: "portal" })?.portalMembership).toBe(true);
    expect(hostedWorkspaceConfiguration({ ...env, OPENPALS_ADMIN_MEMBERSHIP: "local" })?.portalMembership).toBe(false);
    for (const patch of [{ OPENPALS_ADMIN_URL: "" }, { OPENPALS_PUBLIC_URL: "http://acme.example.test" }, { OPENPALS_ADMIN_WORKSPACE: "" }, { OPENPALS_ADMIN_MEMBERSHIP: "PORTAL" }]) {
      expect(hostedWorkspaceConfiguration({ ...env, OPENPALS_ADMIN_MEMBERSHIP: "portal", ...patch })).toBeNull();
    }
    const dir = mkdtempSync(join(tmpdir(), "openpals-hosted-"));
    dirs.push(dir);
    const invalid = { OPENPALS_ADMIN_MEMBERSHIP: "portal" };
    const sessions = new SessionRegistry({ file: join(dir, "sessions.json"), portalMembership: hostedWorkspaceConfiguration(invalid)?.portalMembership === true });
    const issued = sessions.issuePortal({ email: "member@example.test", grant: "g".repeat(43), scopes: ["client"] });
    expect(sessions.authenticate(issued.token)).toBeNull();
  });
});
