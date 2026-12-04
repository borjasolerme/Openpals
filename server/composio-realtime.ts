// Listening for Composio trigger events without a public address: the Pusher channel Composio's SDK subscribes to
// (`triggers.subscribe()` in @composio/core, Dec 2026). Pusher protocol 7 over a WebSocket:
// https://pusher.com/docs/channels/library_auth_reference/pusher-websockets-protocol/
// Composio sends each event as `trigger_to_client`, or as `chunked-trigger_to_client` pieces {id, index, chunk, final}
// when it is large, in one of the payload shapes its SDK reads (v3, v2, v1, legacy).
import { createHash } from "node:crypto";

import type { RealtimeCredentials } from "./composio-triggers.ts";

export interface TriggerEvent {
  /** The Composio trigger instance the event belongs to. */
  triggerId: string;
  triggerSlug: string;
  /** Composio's id for this delivery; a hash of the event when it sends none, so a repeat is still recognized. */
  eventId: string;
  payload: unknown;
  accountId?: string;
}

/** The part of a WebSocket the stream uses; Node's global WebSocket fits it. */
export interface StreamSocket {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type StreamState = "stopped" | "connecting" | "listening" | "offline";

export interface TriggerStreamDeps {
  credentials(): Promise<RealtimeCredentials>;
  authorize(socketId: string, channel: string): Promise<string>;
  onEvent(event: TriggerEvent): void;
  onState?(state: StreamState, detail?: string): void;
  socket?: (url: string) => StreamSocket;
  /** Delays between reconnects, last one repeating. */
  backoffMs?: readonly number[];
  setTimer?: (run: () => void, ms: number) => { cancel(): void };
}

export interface TriggerStream {
  start(): void;
  stop(): void;
  state(): StreamState;
}

const PROTOCOL_QUERY = "protocol=7&client=js&version=8.4.0&flash=false";
const CLUSTER = /^[a-z0-9-]{1,32}$/;
const PUSHER_KEY = /^[A-Za-z0-9]{1,64}$/;
const MAX_CHUNKED = 32;
const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
const DEFAULT_BACKOFF = [1_000, 2_000, 5_000, 15_000, 60_000];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value) as unknown; } catch { return undefined; }
}

function eventHash(triggerId: string, payload: unknown): string {
  return `h${createHash("sha256").update(triggerId).update("\0").update(JSON.stringify(payload) ?? "").digest("hex").slice(0, 40)}`;
}

/** One Composio delivery in any shape its SDK reads; null for anything that is not a trigger event. */
export function parseTriggerMessage(raw: unknown): TriggerEvent | null {
  if (!isRecord(raw)) return null;
  const done = (triggerId: string, triggerSlug: string, eventId: string, payload: unknown, accountId: string): TriggerEvent | null =>
    triggerId ? { triggerId, triggerSlug: triggerSlug.toUpperCase(), eventId: (eventId || eventHash(triggerId, payload)).slice(0, 160), payload, ...(accountId ? { accountId } : {}) } : null;
  const metadata = isRecord(raw.metadata) ? raw.metadata : {};
  if (typeof raw.type === "string" && "data" in raw && isRecord(raw.metadata) && raw.type.startsWith("composio.")) {
    if (!/trigger/.test(raw.type)) return null;
    return done(text(metadata.trigger_id), text(metadata.trigger_slug), text(raw.id), raw.data, text(metadata.connected_account_id));
  }
  if (typeof raw.type === "string" && isRecord(raw.data) && ("trigger_nano_id" in raw.data || "trigger_id" in raw.data)) {
    const { trigger_nano_id: nano, trigger_id: id, connection_nano_id: connection, connection_id: _connectionId, user_id: _userId, ...payload } = raw.data;
    return done(text(nano) || text(id), raw.type, text(raw.log_id) || text(raw.id), payload, text(connection));
  }
  if (typeof raw.trigger_name === "string") {
    return done(text(raw.trigger_id), raw.trigger_name, text(raw.log_id), raw.payload, text(raw.connection_id));
  }
  if (isRecord(raw.metadata) && "appName" in raw) {
    return done(text(metadata.nanoId) || text(metadata.id), text(metadata.triggerName), text(metadata.logId), raw.payload ?? raw.originalPayload,
      text(metadata.connectedAccountId) || text(isRecord(metadata.connection) ? metadata.connection.connectedAccountNanoId : ""));
  }
  return null;
}

export function createTriggerStream(deps: TriggerStreamDeps): TriggerStream {
  const open = deps.socket ?? ((url: string) => new WebSocket(url) as unknown as StreamSocket);
  const timer = deps.setTimer ?? ((run: () => void, ms: number) => {
    const handle = setTimeout(run, ms);
    handle.unref?.();
    return { cancel: () => clearTimeout(handle) };
  });
  const backoff = deps.backoffMs?.length ? deps.backoffMs : DEFAULT_BACKOFF;
  let wanted = false;
  let state: StreamState = "stopped";
  let socket: StreamSocket | null = null;
  let generation = 0;
  let failures = 0;
  let retry: { cancel(): void } | null = null;
  let idle: { cancel(): void } | null = null;
  const chunks = new Map<string, { parts: string[]; final: boolean; bytes: number }>();

  const setState = (next: StreamState, detail?: string) => {
    if (state === next && !detail) return;
    state = next;
    deps.onState?.(next, detail);
  };

  const deliver = (data: unknown) => {
    const event = parseTriggerMessage(parseJson(data));
    if (event) deps.onEvent(event);
  };

  const deliverChunk = (data: unknown) => {
    const piece = parseJson(data);
    if (!isRecord(piece) || typeof piece.id !== "string" || !Number.isInteger(piece.index) || typeof piece.chunk !== "string") return;
    const index = piece.index as number;
    if (index < 0 || index > 10_000) return;
    let entry = chunks.get(piece.id);
    if (!entry) {
      if (chunks.size >= MAX_CHUNKED) chunks.delete(chunks.keys().next().value!);
      entry = { parts: [], final: false, bytes: 0 };
      chunks.set(piece.id, entry);
    }
    entry.parts[index] = piece.chunk;
    entry.bytes += piece.chunk.length;
    if (piece.final === true) entry.final = true;
    if (entry.bytes > MAX_CHUNK_BYTES) { chunks.delete(piece.id); return; }
    if (!entry.final || entry.parts.length !== Object.keys(entry.parts).length) return;
    chunks.delete(piece.id);
    deliver(entry.parts.join(""));
  };

  const drop = (reason: string) => {
    idle?.cancel();
    idle = null;
    const closing = socket;
    socket = null;
    generation += 1;
    if (closing) {
      closing.onopen = closing.onmessage = closing.onclose = closing.onerror = null;
      try { closing.close(1000, "closing"); } catch { /* already closed */ }
    }
    if (!wanted) return;
    failures += 1;
    setState("offline", reason);
    const delay = backoff[Math.min(failures - 1, backoff.length - 1)]!;
    retry = timer(() => { retry = null; void connect(); }, delay);
  };

  const keepAlive = (seconds: number, mine: number) => {
    idle?.cancel();
    const ms = Math.min(Math.max(seconds, 10), 300) * 1_000;
    idle = timer(() => {
      if (mine !== generation || !socket) return;
      socket.send(JSON.stringify({ event: "pusher:ping", data: {} }));
      idle = timer(() => { if (mine === generation) drop("Composio stopped answering"); }, 30_000);
    }, ms);
  };

  async function connect(): Promise<void> {
    if (!wanted || socket) return;
    const mine = ++generation;
    setState("connecting");
    let credentials: RealtimeCredentials;
    try {
      credentials = await deps.credentials();
      if (!CLUSTER.test(credentials.pusherCluster) || !PUSHER_KEY.test(credentials.pusherKey)) throw new Error("Composio sent unreadable realtime settings");
    } catch (error) {
      if (mine === generation) drop(error instanceof Error ? error.message : String(error));
      return;
    }
    if (mine !== generation || !wanted) return;
    const channel = `private-${credentials.projectId}_triggers`;
    const ws = open(`wss://ws-${credentials.pusherCluster}.pusher.com/app/${credentials.pusherKey}?${PROTOCOL_QUERY}`);
    socket = ws;
    ws.onerror = () => { if (mine === generation) drop("The connection to Composio failed"); };
    ws.onclose = (event) => { if (mine === generation) drop(event.reason || "Composio closed the connection"); };
    ws.onmessage = (message) => {
      if (mine !== generation) return;
      const frame = parseJson(message.data);
      if (!isRecord(frame) || typeof frame.event !== "string") return;
      const data = parseJson(frame.data);
      if (frame.event === "pusher:connection_established" && isRecord(data) && typeof data.socket_id === "string") {
        const socketId = data.socket_id;
        keepAlive(Number(data.activity_timeout) || 120, mine);
        deps.authorize(socketId, channel).then((auth) => {
          if (mine === generation) ws.send(JSON.stringify({ event: "pusher:subscribe", data: { auth, channel } }));
        }, (error: unknown) => { if (mine === generation) drop(error instanceof Error ? error.message : String(error)); });
        return;
      }
      keepAlive(120, mine);
      if (frame.event === "pusher:ping") ws.send(JSON.stringify({ event: "pusher:pong", data: {} }));
      else if (frame.event === "pusher_internal:subscription_succeeded") { failures = 0; setState("listening"); }
      else if (frame.event === "pusher:subscription_error" || frame.event === "pusher:error") {
        const said = isRecord(data) ? text(data.message) || text(data.error) : "";
        drop(said ? `Composio refused the event channel: ${said.slice(0, 200)}` : "Composio refused the event channel");
      } else if (frame.channel === channel && frame.event === "trigger_to_client") deliver(frame.data);
      else if (frame.channel === channel && frame.event === "chunked-trigger_to_client") deliverChunk(frame.data);
    };
  }

  return {
    start() {
      if (wanted) return;
      wanted = true;
      failures = 0;
      void connect();
    },
    stop() {
      if (!wanted) return;
      wanted = false;
      retry?.cancel();
      retry = null;
      chunks.clear();
      drop("stopped");
      setState("stopped");
    },
    state: () => state,
  };
}
