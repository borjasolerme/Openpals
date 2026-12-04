import { describe, expect, it, vi } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import { createPresenceRoutes } from "./presence.ts";

function call(auth: RequestAuth, body: unknown) {
  const answers: Array<[number, unknown]> = [];
  const heard = vi.fn((_auth: RequestAuth, _language: string) => {});
  const sawChat = vi.fn((_auth: RequestAuth, _threadId: string) => {});
  const zone = vi.fn((_timeZone: string) => {});
  const route = createPresenceRoutes({ isOwner: (who) => who.scopes.includes("admin"), zone, heard, sawChat });
  const done = route({
    req: {} as never, res: {} as never, url: new URL("http://x/api/presence/active"), path: "/api/presence/active", method: "POST", auth,
    json: ((_res: unknown, status: number, value: unknown) => { answers.push([status, value]); }) as never, readBody: (async () => body) as never,
  });
  return { done, answers, zone, heard, sawChat };
}

describe("POST /api/presence/active", () => {
  it("records only the owner's activation, with a time zone and language it can read", async () => {
    const owner = call({ kind: "loopback", scopes: ["admin", "client"] }, { source: "phone", timeZone: "Asia/Kolkata", language: "pt-BR" });
    await owner.done;
    expect(owner.zone).toHaveBeenCalledWith("Asia/Kolkata");
    expect(owner.heard).toHaveBeenCalledWith(expect.objectContaining({ kind: "loopback" }), "pt-br");
    expect(owner.answers).toEqual([[200, { ok: true }]]);
    const odd = call({ kind: "loopback", scopes: ["admin", "client"] }, { timeZone: "Not/A Zone; drop", language: "<script>" });
    await odd.done;
    expect(odd.zone).not.toHaveBeenCalled();
    expect(odd.heard).not.toHaveBeenCalled();
  });

  it("answers a guest without recording anything", async () => {
    const guest = call({ kind: "loopback", scopes: ["client"], trust: "service" }, { timeZone: "Europe/Paris", language: "fr" });
    await guest.done;
    expect(guest.zone).not.toHaveBeenCalled();
    expect(guest.heard).not.toHaveBeenCalled();
    expect(guest.answers).toEqual([[200, { ok: true }]]);
  });

  it("hears the language the owner's app shows, for the lines written for them, and not a member's", async () => {
    const owner = call({ kind: "loopback", scopes: ["admin", "client"] }, { language: "de-DE" });
    await owner.done;
    expect(owner.heard).toHaveBeenCalledWith(expect.objectContaining({ kind: "loopback" }), "de-de");
    const member = call({ kind: "loopback", scopes: ["client"] }, { language: "es" });
    await member.done;
    expect(member.heard).not.toHaveBeenCalled();
    const none = call({ kind: "loopback", scopes: ["admin", "client"] }, { language: "not a tag" });
    await none.done;
    expect(none.heard).not.toHaveBeenCalled();
  });

  it("passes on the conversation open in the app, and only a well-formed id", async () => {
    const owner = { kind: "loopback", scopes: ["admin", "client"] } as RequestAuth;
    const open = call(owner, { source: "desktop", language: "en", threadId: "3f2a-thread_1" });
    await open.done;
    expect(open.sawChat).toHaveBeenCalledWith(owner, "3f2a-thread_1");
    for (const threadId of ["../etc", "x".repeat(101), 42, ""]) {
      const odd = call(owner, { threadId });
      await odd.done;
      expect(odd.sawChat).not.toHaveBeenCalled();
    }
  });
});
