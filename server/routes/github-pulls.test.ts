import type { IncomingMessage, ServerResponse } from "node:http";
import { expect, it, vi } from "vitest";
import { requiredScope, type RequestAuth } from "../request-auth.ts";
import { createGithubPullRoutes } from "./github-pulls.ts";
import type { RouteContext } from "./table.ts";

const PATH = "/api/github/pulls";
const read = vi.fn(async () => ({}));

async function post(auth: RequestAuth, body: unknown): Promise<number> {
  const json = vi.fn();
  await createGithubPullRoutes(read)({
    req: {} as IncomingMessage, res: {} as ServerResponse, url: new URL(`http://localhost${PATH}`), path: PATH, method: "POST",
    auth, json, readBody: async () => body,
  } as unknown as RouteContext);
  return json.mock.calls[0]![1] as number;
}

it("answers the owner, and never a member or a bot's shell on a shared server", async () => {
  expect(await post({ kind: "loopback", scopes: ["admin", "client"] }, { pulls: ["a/b/1"] })).toBe(200);
  expect(read).toHaveBeenCalledExactlyOnceWith(["a/b/1"]);
  expect(await post({ kind: "loopback", trust: "service", scopes: ["client"] }, { pulls: ["a/b/1"] })).toBe(403);
  expect(read).toHaveBeenCalledOnce();
  expect(requiredScope("POST", PATH)).toBe("admin");
});

it("refuses a list it cannot read", async () => {
  expect(await post({ kind: "loopback", scopes: ["admin"] }, { pulls: [1] })).toBe(400);
});
