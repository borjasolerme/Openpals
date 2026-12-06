// The desktop bundle served from OPENPALS_STATIC_DIR: content types, cache rules and the SPA fallback.
import { readFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, join } from "node:path";

import { compress, sendBody, type ContentEncoding } from "./harness/compress.ts";

const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

const COMPRESSIBLE = new Set([".html", ".js", ".css", ".txt", ".svg", ".json", ".webmanifest"]);

/** Never framed (a hidden frame could act on a pair or sign-in page unseen), and no Referer. */
const PAGE_HEADERS = { "content-security-policy": "frame-ancestors 'none'", "x-frame-options": "DENY", "referrer-policy": "no-referrer" } as const;

const PAGES: Record<string, string> = { "/": "/index.html" };

const compressedAssets = new Map<string, Buffer>();

function compressOnce(file: string) {
  return (bytes: Buffer, encoding: ContentEncoding): Buffer => {
    const key = `${encoding}:${file}`;
    const cached = compressedAssets.get(key);
    if (cached) return cached;
    const encoded = compress(bytes, encoding, "once");
    compressedAssets.set(key, encoded);
    return encoded;
  };
}

/** Public by design: the same bundle anyone can download, with no secrets, and /pair must load before a session exists. */
export function serveStatic(res: ServerResponse, path: string, staticDir: string | null): boolean {
  if (!staticDir) return false;
  const safe = PAGES[path] ?? path.replace(/\.\./g, "");
  const file = join(staticDir, safe);
  const data = readOrNull(file);
  if (!data) {
    // SPA fallback, never immutable: a missing chunk answered with the page must not stay cached under the chunk's URL.
    const page = readOrNull(join(staticDir, "index.html"));
    if (!page) return false;
    sendBody(res, 200, { "content-type": "text/html", "cache-control": "no-cache", ...PAGE_HEADERS }, page);
    return true;
  }
  const type = MIME[extname(file)] ?? "application/octet-stream";
  // Vite content-hashes every file under /assets/, so those URLs are immutable while public/ has no assets/ dir.
  const immutable = safe.startsWith("/assets/");
  const cache = type === "text/html" ? "no-cache" : immutable ? "public, max-age=31536000, immutable" : null;
  const headers = { "content-type": type, ...(type === "text/html" ? PAGE_HEADERS : {}), ...(cache ? { "cache-control": cache } : {}) };
  if (COMPRESSIBLE.has(extname(file))) {
    sendBody(res, 200, headers, data, immutable ? compressOnce(file) : compress);
  } else {
    res.writeHead(200, headers);
    res.end(data);
  }
  return true;
}

function readOrNull(file: string): Buffer | null {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}
