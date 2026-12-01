import { createServer, request, type IncomingHttpHeaders, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";

import { preferredEncoding, sendBody } from "./compress.ts";
import { json } from "./http.ts";

describe("preferredEncoding", () => {
  it("prefers brotli, falls back to gzip, and honours refusals and weights", () => {
    expect(preferredEncoding("gzip, deflate, br")).toBe("br");
    expect(preferredEncoding("gzip, deflate")).toBe("gzip");
    expect(preferredEncoding("br;q=0, gzip")).toBe("gzip");
    expect(preferredEncoding("br;q=0.5, gzip;q=0.8")).toBe("gzip");
    expect(preferredEncoding("*")).toBe("br");
    expect(preferredEncoding("*, br;q=0")).toBe("gzip");
    expect(preferredEncoding(["gzip", "br"])).toBe("br");
  });

  it("answers nothing when no supported encoding is acceptable", () => {
    expect(preferredEncoding(undefined)).toBeNull();
    expect(preferredEncoding("")).toBeNull();
    expect(preferredEncoding("identity")).toBeNull();
    expect(preferredEncoding("deflate, zstd")).toBeNull();
    expect(preferredEncoding("gzip;q=0, br;q=0")).toBeNull();
    expect(preferredEncoding("gzip;q=nonsense")).toBeNull();
  });
});

type Answer = { status: number; headers: IncomingHttpHeaders; raw: Buffer; text: string };

let close: (() => void) | null = null;
afterEach(() => {
  close?.();
  close = null;
});

async function fetchRaw(handler: RequestListener, acceptEncoding?: string): Promise<Answer> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  close = () => server.close();
  const { port } = server.address() as AddressInfo;
  return await new Promise<Answer>((resolve, reject) => {
    const headers = acceptEncoding === undefined ? {} : { "accept-encoding": acceptEncoding };
    request({ host: "127.0.0.1", port, path: "/", headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        const raw = Buffer.concat(chunks);
        const encoding = res.headers["content-encoding"];
        const plain = encoding === "br" ? brotliDecompressSync(raw) : encoding === "gzip" ? gunzipSync(raw) : raw;
        resolve({ status: res.statusCode ?? 0, headers: res.headers, raw, text: plain.toString("utf8") });
      });
    }).on("error", reject).end();
  });
}

const big = { messages: Array.from({ length: 400 }, (_, i) => ({ id: `m${i}`, text: "مرحبا 中文 😀 hello ".repeat(4) })) };

describe("json", () => {
  it("compresses a large body with brotli when the client accepts it, and the body round-trips exactly", async () => {
    const answer = await fetchRaw((_req, res) => json(res, 200, big), "gzip, deflate, br");
    expect(answer.headers["content-encoding"]).toBe("br");
    expect(answer.headers.vary).toBe("accept-encoding");
    expect(answer.headers["content-type"]).toBe("application/json");
    expect(Number(answer.headers["content-length"])).toBe(answer.raw.length);
    expect(answer.raw.length).toBeLessThan(Buffer.byteLength(JSON.stringify(big)) / 4);
    expect(JSON.parse(answer.text)).toEqual(big);
  });

  it("uses gzip for a client without brotli", async () => {
    const answer = await fetchRaw((_req, res) => json(res, 201, big), "gzip");
    expect(answer.status).toBe(201);
    expect(answer.headers["content-encoding"]).toBe("gzip");
    expect(JSON.parse(answer.text)).toEqual(big);
  });

  it("sends the plain bytes to a client that names no encoding, so proxies that rewrite bodies can still read them", async () => {
    const answer = await fetchRaw((_req, res) => json(res, 200, big));
    expect(answer.headers["content-encoding"]).toBeUndefined();
    expect(answer.headers.vary).toBe("accept-encoding");
    expect(answer.raw.toString("utf8")).toBe(JSON.stringify(big));
  });

  it("leaves a small body alone", async () => {
    const answer = await fetchRaw((_req, res) => json(res, 404, { error: "no such bot" }), "br, gzip");
    expect(answer.status).toBe(404);
    expect(answer.headers["content-encoding"]).toBeUndefined();
    expect(answer.headers.vary).toBeUndefined();
    expect(answer.text).toBe('{"error":"no such bot"}');
  });
});

describe("sendBody", () => {
  it("ends an empty response without a body", async () => {
    const answer = await fetchRaw((_req, res) => sendBody(res, 204, {}, undefined), "br");
    expect(answer.status).toBe(204);
    expect(answer.raw.length).toBe(0);
  });
});
