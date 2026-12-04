import type { ServerResponse } from "node:http";
import type { StreamSeen, Viewer, VisibleSet } from "../bot-visibility.ts";
import type { ReplayBuffer } from "../host/sse-replay.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { SessionRegistry } from "../sessions.ts";
import { openSseHeartbeat } from "../sse-fanout.ts";
import type { Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface SseClient {
  res: ServerResponse;
  admin: boolean;
  screens: boolean;
  /** Revoking or expiring this session must end the stream, not just future requests. */
  sessionId?: string;
  backpressured: boolean;
  viewer: Viewer;
  seen: StreamSeen;
  /** Stops the heartbeat and leaves `sseClients` before ending the response; every way a stream ends goes through it. */
  close: () => void;
}

export interface EventStreamRouteDeps {
  store: Pick<Store, "bots" | "groups">;
  sessions: Pick<SessionRegistry, "isLive">;
  sseClients: Set<SseClient>;
  replayBuffer: ReplayBuffer;
  STREAM_ID: string;
  SSE_HEARTBEAT_MS: number;
  lastSeq(): number;
  audienceChangedAt(): number;
  viewerFor(auth: RequestAuth): Viewer;
  visibleTo(viewer: Viewer): VisibleSet;
  cursorSeq(raw: string | string[] | undefined): number | null;
  wants(client: SseClient, kind: string): boolean;
  memberFrame(client: SseClient, seq: number, payload: Record<string, unknown>, clientFrame: string | null): string | null;
}

export function createEventStreamRoutes(deps: EventStreamRouteDeps): RouteHandler {
  const { store, sessions, sseClients, replayBuffer, STREAM_ID, SSE_HEARTBEAT_MS, viewerFor, visibleTo, cursorSeq, wants, memberFrame } = deps;
  return async ({ req, res, url, path, method, auth }) => {
    if (method === "GET" && path === "/api/events") {
      const viewer = viewerFor(auth), lastSeq = deps.lastSeq(), audienceChangedAt = deps.audienceChangedAt();
      const visibleNow = visibleTo(viewer);
      const client: SseClient = {
        res,
        admin: auth.scopes.includes("admin"),
        screens: url.searchParams.get("screens") !== "off",
        backpressured: false,
        viewer,
        seen: viewer.kind === "all" ? { bots: new Set(), groups: new Set() } : {
          bots: new Set(store.bots.filter((bot) => visibleNow.bot(bot.id)).map((bot) => bot.id)),
          groups: new Set(store.groups.filter((group) => visibleNow.group(group.id)).map((group) => group.id)),
        },
        // A comment frame keeps intermediaries from idling the connection; a data frame resets EventSource's own liveness watchdog. Heartbeats carry no id.
        close: openSseHeartbeat(res, {
          everyMs: SSE_HEARTBEAT_MS,
          live: () => !client.sessionId || sessions.isLive(client.sessionId),
          onClose: () => sseClients.delete(client),
        }),
      };
      if (auth.kind === "session") client.sessionId = auth.session.id;
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
        // Honoured by nginx-compatible reverse proxies; harmless elsewhere.
        "x-accel-buffering": "no",
      });

      // EventSource reconnects with a newer Last-Event-ID while the URL keeps an older ?since=: prefer the header, or the stale query replays forever.
      const since =
        cursorSeq(req.headers["last-event-id"]) ??
        cursorSeq(url.searchParams.get("since") ?? undefined);
      // A cursor that fell off the buffer gets no partial replay: it would leave a permanent hole.
      const resumed =
        since !== null &&
        since <= lastSeq &&
        replayBuffer.covers(since, lastSeq) &&
        // A replay is judged by today's audience and cannot withdraw what an audience change hid: snapshot instead.
        !(viewer.kind === "member" && audienceChangedAt > 0 && since <= audienceChangedAt);
      res.write(
        `data: ${JSON.stringify({
          kind: "hello",
          cursor: `${STREAM_ID}:${lastSeq}`,
          resumed,
        })}\n\n`,
      );
      if (resumed) {
        for (const buffered of replayBuffer) {
          if (buffered.seq <= since || !wants(client, buffered.kind)) continue;
          const frame = buffered.payload
              ? memberFrame(client, buffered.seq, buffered.payload, client.admin ? buffered.frame : buffered.clientFrame)
              : client.admin
                ? buffered.frame
                : buffered.clientFrame;
          if (frame) res.write(frame);
        }
      }

      sseClients.add(client);
      req.socket.setTimeout(0);
      req.on("close", client.close);
      return;
    }
    return PASS;
  };
}
