import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";

import { harnessClientFromEnv } from "./agents-client.ts";

async function against(handler: RequestListener, run: (client: ReturnType<typeof harnessClientFromEnv>, stop: () => Promise<void>) => Promise<void>) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const stop = () => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); });
  try {
    await run(harnessClientFromEnv({ OPENPALS_HARNESS_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, OPENPALS_COMMS_TOKEN: "t" }), stop);
  } finally { await stop(); }
}

it("says what a lost connection means for the call: a read is safe to repeat, a change may have happened, a refused one did not run", () =>
  against((req) => req.socket.destroy(), async (client, stop) => {
    await expect(client.api("/api/internal/x")).rejects.toThrow(/Nothing was changed: make the call again/);
    await expect(client.api("/api/internal/x", { method: "POST", body: "{}" })).rejects.toThrow(/may or may not have taken effect/);
    await stop();
    await expect(client.api("/api/internal/x")).rejects.toThrow(/restarting, so this call did not run/);
  }));

it("opens a connection for each call, so none is made on one the server is closing", () => {
  const ports = new Set<number | undefined>();
  return against((req, res) => { ports.add(req.socket.remotePort); res.end("{}"); }, async (client) => {
    await client.api("/a");
    await client.api("/b");
    expect(ports.size).toBe(2);
  });
});
