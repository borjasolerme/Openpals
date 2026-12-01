import type { OutgoingHttpHeaders, ServerResponse } from "node:http";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export type ContentEncoding = "br" | "gzip";

export type Effort = "live" | "once";

const MIN_COMPRESSED_BYTES = 1024;

const BROTLI_QUALITY: Record<Effort, number> = { live: 4, once: 6 };
const GZIP_LEVEL: Record<Effort, number> = { live: 1, once: 6 };

export function preferredEncoding(acceptEncoding: string | string[] | undefined): ContentEncoding | null {
  const header = Array.isArray(acceptEncoding) ? acceptEncoding.join(",") : (acceptEncoding ?? "");
  const weights = new Map<string, number>();
  for (const part of header.split(",")) {
    const [name = "", ...params] = part.split(";").map((piece) => piece.trim().toLowerCase());
    if (!name) continue;
    const q = params.find((param) => param.startsWith("q="));
    const weight = q === undefined ? 1 : Number(q.slice(2));
    weights.set(name, Number.isFinite(weight) ? weight : 0);
  }
  const weightOf = (encoding: ContentEncoding): number => weights.get(encoding) ?? weights.get("*") ?? 0;
  const br = weightOf("br");
  const gzip = weightOf("gzip");
  if (br <= 0 && gzip <= 0) return null;
  return br >= gzip ? "br" : "gzip";
}

export function compress(data: Buffer, encoding: ContentEncoding, effort: Effort = "live"): Buffer {
  if (encoding === "gzip") return gzipSync(data, { level: GZIP_LEVEL[effort] });
  return brotliCompressSync(data, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY[effort],
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
      [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
    },
  });
}

export function sendBody(
  res: ServerResponse,
  status: number,
  headers: OutgoingHttpHeaders,
  data: Buffer | string | undefined,
  encode: (bytes: Buffer, encoding: ContentEncoding) => Buffer = compress,
): void {
  const bytes = typeof data === "string" ? Buffer.from(data) : data;
  if (bytes === undefined || bytes.length < MIN_COMPRESSED_BYTES) {
    res.writeHead(status, headers);
    res.end(bytes);
    return;
  }
  const encoding = preferredEncoding(res.req?.headers["accept-encoding"]);
  const body = encoding ? encode(bytes, encoding) : bytes;
  res.writeHead(status, {
    ...headers,
    vary: "accept-encoding",
    ...(encoding ? { "content-encoding": encoding } : {}),
    "content-length": body.length,
  });
  res.end(body);
}
