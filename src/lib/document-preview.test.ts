import { describe, expect, it, vi } from "vitest";

import {
  assertZipWithinLimits, DOCUMENT_MAX_BYTES, DocumentPreviewError, documentKind, readResponseBytes, runDocumentWorker,
  ZIP_MAX_ENTRIES, ZIP_MAX_INFLATED_BYTES, zipInflatedSize,
} from "./document-preview";
import { claimInflatedSize, tinyDocx } from "@/testing/document-fixtures";

/** Just a zip's central directory: `entries` empty, unnamed files. */
function centralDirectory(entries: number): Uint8Array {
  const bytes = new Uint8Array(entries * 46 + 22);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < entries; index += 1) view.setUint32(index * 46, 0x02014b50, true);
  const end = entries * 46;
  view.setUint32(end, 0x06054b50, true);
  view.setUint16(end + 8, entries, true);
  view.setUint16(end + 10, entries, true);
  view.setUint32(end + 12, entries * 46, true);
  return bytes;
}

const signal = new AbortController().signal;

describe("documentKind", () => {
  it.each([
    ["report.pdf", "pdf"], ["REPORT.PDF", "pdf"], ["notes.docx", "docx"], ["book.xlsx", "sheet"], ["macro.xlsm", "sheet"],
    ["old.xls", "sheet"], ["calc.ods", "sheet"],
  ])("knows %s", (name, kind) => expect(documentKind(name)).toBe(kind));
  it.each(["notes.doc", "data.csv", "page.html", "pdf", "archive.pdf.zip", "deck.pptx"])("leaves %s to other previews", (name) => {
    expect(documentKind(name)).toBeNull();
  });
});

describe("readResponseBytes", () => {
  it("reads a whole body", async () => {
    expect(await readResponseBytes(new Response(new Uint8Array([1, 2, 3])), signal)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("refuses an announced or streamed body over the cap as too big", async () => {
    const announced = new Response("x", { headers: { "content-length": String(DOCUMENT_MAX_BYTES + 1) } });
    await expect(readResponseBytes(announced, signal)).rejects.toMatchObject({ problem: "size" });
    await expect(readResponseBytes(new Response(new Uint8Array(11)), signal, 10)).rejects.toMatchObject({ problem: "size" });
  });
});

describe("zip limits", () => {
  const docx = tinyDocx("<w:p/>");

  it("reads the declared entry count and inflated size from the central directory", () => {
    expect(zipInflatedSize(docx)).toEqual({ entries: 4, bytes: expect.any(Number) });
    expect(zipInflatedSize(new TextEncoder().encode("not a zip"))).toBeNull();
  });

  it("refuses a zip bomb before any reader inflates it", () => {
    expect(() => assertZipWithinLimits(docx)).not.toThrow();
    expect(() => assertZipWithinLimits(claimInflatedSize(docx, ZIP_MAX_INFLATED_BYTES))).toThrow(DocumentPreviewError);
    expect(() => assertZipWithinLimits(claimInflatedSize(docx, 0xffffffff))).toThrow(expect.objectContaining({ problem: "size" }));
    expect(() => assertZipWithinLimits(new TextEncoder().encode("%PDF-1.4"))).toThrow(expect.objectContaining({ problem: "format" }));
  });

  it("refuses a zip with too many entries", () => {
    expect(() => assertZipWithinLimits(centralDirectory(ZIP_MAX_ENTRIES))).not.toThrow();
    expect(() => assertZipWithinLimits(centralDirectory(ZIP_MAX_ENTRIES + 1))).toThrow(expect.objectContaining({ problem: "size" }));
  });
});

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  posted: unknown[] = [];
  terminate = vi.fn();
  postMessage(message: unknown) { this.posted.push(message); }
}

describe("runDocumentWorker", () => {
  const start = (timeoutMs = 1000, controller = new AbortController()) => {
    const worker = new FakeWorker();
    const result = runDocumentWorker<string>(worker as unknown as Worker, new Uint8Array([7]), controller.signal, timeoutMs);
    return { worker, result, controller };
  };

  it("resolves the worker's result and terminates it", async () => {
    const { worker, result } = start();
    expect(worker.posted).toEqual([new Uint8Array([7])]);
    worker.onmessage!({ data: { result: "<p>ok</p>" } } as MessageEvent);
    await expect(result).resolves.toBe("<p>ok</p>");
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("passes the worker's problem on", async () => {
    const { worker, result } = start();
    worker.onmessage!({ data: { problem: "size" } } as MessageEvent);
    await expect(result).rejects.toMatchObject({ problem: "size" });
  });

  it("treats a crashed worker as an unreadable file", async () => {
    const { worker, result } = start();
    worker.onerror!();
    await expect(result).rejects.toMatchObject({ problem: "format" });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("stops a worker that runs too long, and one whose preview closed", async () => {
    vi.useFakeTimers();
    try {
      const slow = start(50);
      vi.advanceTimersByTime(50);
      await expect(slow.result).rejects.toMatchObject({ problem: "size" });
      expect(slow.worker.terminate).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
    const closed = start();
    closed.controller.abort();
    await expect(closed.result).rejects.toBeDefined();
    expect(closed.worker.terminate).toHaveBeenCalledOnce();
  });
});
