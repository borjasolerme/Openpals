import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";

import { serveStatic } from "./static-files.ts";

const dir = mkdtempSync(join(tmpdir(), "openpals-static-"));
writeFileSync(join(dir, "index.html"), "app");
mkdirSync(join(dir, "assets"));
writeFileSync(join(dir, "assets", "app-1a2b.js"), "js");
const bundle = "export const greeting = () => console.log(hola);\n".repeat(200);
writeFileSync(join(dir, "assets", "big-3c4d.js"), bundle);
writeFileSync(join(dir, "assets", "logo-5e6f.png"), Buffer.alloc(4096, 7));
writeFileSync(join(dir, "assets", "decoder.wasm"), Buffer.from([0, 0x61, 0x73, 0x6d]));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function get(path: string, staticDir: string = dir, acceptEncoding?: string) {
  const answer: { status?: number; headers: Record<string, string>; body?: string; bytes?: Buffer } = { headers: {} };
  const res = {
    req: { headers: acceptEncoding === undefined ? {} : { "accept-encoding": acceptEncoding } },
    writeHead(status: number, headers: Record<string, string>) { answer.status = status; answer.headers = headers; return res; },
    end(data: Buffer) { answer.bytes = data; answer.body = String(data); },
  } as unknown as ServerResponse;
  return { served: serveStatic(res, path, staticDir), ...answer };
}

describe("serveStatic", () => {
  it("answers the app's paths with the app, never cached, and keeps hashed assets for good", () => {
    const app = get("/");
    expect(app.body).toBe("app");
    expect(app.headers).toMatchObject({ "content-type": "text/html", "cache-control": "no-cache", "x-frame-options": "DENY" });
    expect(get("/settings").body).toBe("app");
    expect(get("/assets/app-1a2b.js").headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("compresses a text asset for a client that accepts it, once, and leaves images as they are", () => {
    const first = get("/assets/big-3c4d.js", dir, "gzip, br");
    expect(first.headers).toMatchObject({ "content-encoding": "br", vary: "accept-encoding", "content-type": "text/javascript" });
    expect(brotliDecompressSync(first.bytes!).toString("utf8")).toBe(bundle);
    expect(first.bytes!.length).toBeLessThan(bundle.length / 10);
    expect(get("/assets/big-3c4d.js", dir, "gzip, br").bytes).toBe(first.bytes);
    expect(get("/assets/big-3c4d.js").headers["content-encoding"]).toBeUndefined();
    expect(get("/assets/logo-5e6f.png", dir, "br").headers["content-encoding"]).toBeUndefined();
  });

  it("serves WebAssembly as such, so the browser can compile it while it streams", () => {
    expect(get("/assets/decoder.wasm").headers["content-type"]).toBe("application/wasm");
  });
});
