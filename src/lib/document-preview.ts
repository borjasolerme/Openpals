import { PREVIEW_MAX_BYTES } from "../../shared/upload-limits";

export type DocumentKind = "pdf" | "docx" | "sheet";

/** Why a document is not shown: "size" is over a preview limit, "load" a failed download, "format" a file the reader
 * refused, "password" an encrypted PDF. */
export type DocumentProblem = "size" | "load" | "format" | "password";

export const DOCUMENT_MAX_BYTES = PREVIEW_MAX_BYTES;
/** Security: Office files are zips, so a small file can inflate to gigabytes; the central directory is checked first. */
export const ZIP_MAX_INFLATED_BYTES = 256 * 1024 * 1024;
export const ZIP_MAX_ENTRIES = 20_000;
export const PDF_MAX_PAGES = 1000;
export const SHEET_MAX_ROWS = 100_000;
export const SHEET_MAX_COLUMNS = 200;
export const WORKBOOK_MAX_SHEETS = 100;
export const WORKBOOK_MAX_CELLS = 2_000_000;
export const DOCX_MAX_HTML_CHARS = 40 * 1024 * 1024;
export const DOCUMENT_WORKER_TIMEOUT_MS = 60_000;

const KINDS: Record<string, DocumentKind> = { pdf: "pdf", docx: "docx", xlsx: "sheet", xlsm: "sheet", xls: "sheet", ods: "sheet" };

export function documentKind(name: string): DocumentKind | null {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return extension ? KINDS[extension] ?? null : null;
}

export class DocumentPreviewError extends Error {
  constructor(readonly problem: DocumentProblem) {
    super(problem);
  }
}

export function documentProblem(reason: unknown): DocumentProblem {
  return reason instanceof DocumentPreviewError ? reason.problem : "format";
}

/** A preview limit, not a download limit: a response without a length is counted as it streams. */
export async function readResponseBytes(response: Response, signal: AbortSignal, maxBytes = DOCUMENT_MAX_BYTES): Promise<Uint8Array> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new DocumentPreviewError("size");
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) throw new DocumentPreviewError("size");
      parts.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}

const ZIP_END = 0x06054b50;
const ZIP_ENTRY = 0x02014b50;
const ZIP64_MARK = 0xffffffff;

/** The entry count and total inflated size a zip's central directory declares, or null when the bytes are not a zip.
 * Zip64 sizes count as unlimited: no Office file under the download cap needs them. */
export function zipInflatedSize(bytes: Uint8Array): { entries: number; bytes: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const earliest = Math.max(0, bytes.byteLength - 22 - 0xffff);
  let end = -1;
  for (let offset = bytes.byteLength - 22; offset >= earliest; offset -= 1) {
    if (view.getUint32(offset, true) === ZIP_END) { end = offset; break; }
  }
  if (end < 0) return null;
  const entries = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  if (entries === 0xffff || offset === ZIP64_MARK) return { entries, bytes: Number.POSITIVE_INFINITY };
  let total = 0;
  for (let index = 0; index < entries; index += 1) {
    if (offset + 46 > bytes.byteLength || view.getUint32(offset, true) !== ZIP_ENTRY) return null;
    const inflated = view.getUint32(offset + 24, true);
    total += inflated === ZIP64_MARK ? Number.POSITIVE_INFINITY : inflated;
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
  return { entries, bytes: total };
}

/** Security: refuses a zip that would inflate past the preview's memory budget before any reader opens it. */
export function assertZipWithinLimits(bytes: Uint8Array): void {
  const size = zipInflatedSize(bytes);
  if (!size) throw new DocumentPreviewError("format");
  if (size.entries > ZIP_MAX_ENTRIES || size.bytes > ZIP_MAX_INFLATED_BYTES) throw new DocumentPreviewError("size");
}

export interface WorkerReply<T> { result?: T; problem?: DocumentProblem }

/** Runs one job in a fresh worker that is always terminated: on reply, failure, timeout or abort. */
export function runDocumentWorker<T>(worker: Worker, bytes: Uint8Array, signal: AbortSignal, timeoutMs = DOCUMENT_WORKER_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();
      settle();
    };
    const abort = () => finish(() => reject(signal.reason));
    const timer = setTimeout(() => finish(() => reject(new DocumentPreviewError("size"))), timeoutMs);
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<WorkerReply<T>>) => finish(() => event.data.result !== undefined
      ? resolve(event.data.result)
      : reject(new DocumentPreviewError(event.data.problem ?? "format")));
    worker.onerror = () => finish(() => reject(new DocumentPreviewError("format")));
    if (signal.aborted) abort();
    else worker.postMessage(bytes);
  });
}

/** The worker side of runDocumentWorker. */
export function serveDocumentJob<T>(scope: { onmessage: ((event: MessageEvent<Uint8Array>) => void) | null; postMessage(message: WorkerReply<T>): void }, job: (bytes: Uint8Array) => Promise<T> | T) {
  scope.onmessage = async (event) => {
    try {
      scope.postMessage({ result: await job(event.data) });
    } catch (reason) {
      scope.postMessage({ problem: documentProblem(reason) });
    }
  };
}
