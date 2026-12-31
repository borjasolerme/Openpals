import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import type { LibraryItem } from "../shared/library.ts";
import type { AttentionRow, BrokenApp } from "./message-attention-query.ts";
import type { MemoryRow, RecallRow } from "./message-recall-query.ts";
import type { SearchHit } from "./message-search-query.ts";

/** What the worker reads, each with the answer it gives. */
export type MessageRead =
  | { read: "search"; query: string; limit: number; threadId?: string }
  | { read: "library"; threadIds: readonly string[] }
  | { read: "recall-messages"; match: string; threadIds: readonly string[]; limit: number }
  | { read: "recall-memory"; match: string; botId: string; limit: number }
  | { read: "attention"; since: number }
  | { read: "mended"; broken: readonly BrokenApp[] }
  | { read: "answered"; asked: ReadonlyArray<{ threadId: string; at: number }> };
export type MessageReadReply = { id: number; found: unknown[] } | { id: number; failed: true };

class SearchUnavailable extends Error {
  readonly status = 503;
}

export class MessageSearchWorker {
  private worker: Worker | undefined;
  private stopping: Promise<void> = Promise.resolve();
  private sequence = 0;
  private readonly pending = new Map<number, {
    resolve: (found: unknown[]) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();

  private readonly file: string;
  private readonly timeoutMs: number;
  private readonly maxPending: number;
  constructor(file: string, options: { timeoutMs?: number; maxPending?: number } = {}) {
    this.file = file;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxPending = options.maxPending ?? 8;
  }

  search(query: string, limit: number, threadId?: string): Promise<SearchHit[]> {
    return this.ask<SearchHit>({ read: "search", query, limit, threadId });
  }

  library(threadIds: readonly string[]): Promise<LibraryItem[]> {
    return this.ask<LibraryItem>({ read: "library", threadIds });
  }

  recallMessages(match: string, threadIds: readonly string[], limit: number): Promise<RecallRow[]> {
    return this.ask<RecallRow>({ read: "recall-messages", match, threadIds, limit });
  }

  recallMemory(match: string, botId: string, limit: number): Promise<MemoryRow[]> {
    return this.ask<MemoryRow>({ read: "recall-memory", match, botId, limit });
  }

  attention(since: number): Promise<AttentionRow[]> {
    return this.ask<AttentionRow>({ read: "attention", since });
  }

  mended(broken: readonly BrokenApp[]): Promise<string[]> {
    return this.ask<string>({ read: "mended", broken });
  }

  answered(asked: ReadonlyArray<{ threadId: string; at: number }>): Promise<string[]> {
    return this.ask<string>({ read: "answered", asked });
  }

  private ask<Found>(read: MessageRead): Promise<Found[]> {
    if (this.pending.size >= this.maxPending) return Promise.reject(new SearchUnavailable("Search is busy. Try again shortly."));
    if (!this.worker) {
      const source = new URL("./message-search.worker.ts", import.meta.url);
      const worker = new Worker(existsSync(source) ? source : new URL("./message-search.worker.js", import.meta.url), {
        workerData: { file: this.file },
        // Do not inherit test loaders or inspector ports into the worker.
        execArgv: [],
      });
      this.worker = worker;
      worker.on("message", (reply: MessageReadReply) => {
        if (this.worker !== worker) return;
        const request = this.pending.get(reply.id);
        if (!request) return;
        clearTimeout(request.timer);
        this.pending.delete(reply.id);
        if ("failed" in reply) request.reject(new SearchUnavailable("Search could not finish. Try again shortly."));
        else request.resolve(reply.found);
        if (!this.pending.size) worker.unref();
      });
      worker.on("error", () => {
        if (this.worker === worker) void this.close();
      });
      worker.on("exit", () => {
        if (this.worker === worker) void this.close();
      });
    }
    const worker = this.worker;
    worker.ref();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { void this.close(); }, this.timeoutMs);
      this.pending.set(id, { resolve: (found) => resolve(found as Found[]), reject, timer });
      try { worker.postMessage({ id, ...read }); }
      catch { void this.close(); }
    });
  }

  async close(): Promise<void> {
    const worker = this.worker;
    this.worker = undefined;
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(new SearchUnavailable("Search was interrupted. Try again shortly."));
    }
    this.pending.clear();
    if (worker) this.stopping = Promise.all([this.stopping, worker.terminate()]).then(() => {});
    await this.stopping;
  }
}
