import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import { SharedComputers } from "../shared-computers.ts";
import type { SharedComputerControl } from "../shared-computer-control.ts";
import { createSharedComputerRoutes } from "./shared-computers.ts";
import type { RouteContext } from "./table.ts";

const ENVIRONMENT = "5c1f2a52-6f0e-4a7e-9d39-0b7a4f1f2a10";
const SECRET = "ab".repeat(32);
const registration = { id: "0b7a4f1f-6f0e-4a7e-9d39-5c1f2a522a10", name: "Study Mac", environmentId: ENVIRONMENT, folders: [], terminal: false, computer: true };

function connect(headers: Record<string, string>) {
  const computers = new SharedComputers(() => true);
  const route = createSharedComputerRoutes({
    accepted: () => true, computers, sessionLive: () => true, environmentId: ENVIRONMENT,
    rename: () => false, forget: () => false, test: async () => ({ ok: true }), control: {} as SharedComputerControl,
  });
  const answers: Array<{ status: number; body: unknown }> = [];
  const context = {
    req: { headers: { "content-type": "application/json", ...headers } } as unknown as IncomingMessage,
    res: {} as ServerResponse, url: new URL("http://server.test/api/shared-computers/connect"),
    path: "/api/shared-computers/connect", method: "POST",
    auth: { kind: "session", scopes: ["lend"], session: { id: "session-1" } } as unknown as RequestAuth,
    json: (_res: ServerResponse, status: number, body: unknown) => { answers.push({ status, body }); },
    readBody: async () => registration,
  } as unknown as RouteContext;
  return { answered: route(context).then(() => answers), computers };
}

describe("a desktop connecting the computer it lends", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["x-openpals-computer-secret", "x-omb-computer-secret"])("is taken with its secret in %s", async (header) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { answered, computers } = connect({ [header]: SECRET });
    expect(await answered).toEqual([{ status: 200, body: { ok: true } }]);
    expect(computers.liveJob(registration.id, "session-1", SECRET, "no-job")).toBe(false);
  });

  it("is refused without a secret, and the refusal is logged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(connect({}).answered).rejects.toMatchObject({ status: 400 });
    expect(warn).toHaveBeenCalledWith("lending: connect failed: Invalid computer credential");
  });
});
