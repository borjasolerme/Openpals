import { describe, expect, it } from "vitest";

import { createTriggerStream, parseTriggerMessage, type StreamSocket, type StreamState, type TriggerEvent } from "./composio-realtime.ts";

class FakeSocket implements StreamSocket {
  onopen: StreamSocket["onopen"] = null;
  onmessage: StreamSocket["onmessage"] = null;
  onclose: StreamSocket["onclose"] = null;
  onerror: StreamSocket["onerror"] = null;
  sent: unknown[] = [];
  closed = false;
  readonly url: string;
  constructor(url: string) { this.url = url; }
  send(data: string) { this.sent.push(JSON.parse(data)); }
  close() { this.closed = true; }
  frame(event: string, data: unknown, channel?: string) {
    this.onmessage?.({ data: JSON.stringify({ event, data: typeof data === "string" ? data : JSON.stringify(data), ...(channel ? { channel } : {}) }) });
  }
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function harness() {
  const sockets: FakeSocket[] = [];
  const events: TriggerEvent[] = [];
  const states: Array<[StreamState, string | undefined]> = [];
  const timers: Array<{ ms: number; run: () => void; cancelled: boolean }> = [];
  const authorized: string[] = [];
  const stream = createTriggerStream({
    credentials: async () => ({ projectId: "pr_9", pusherKey: "key123", pusherCluster: "mt1" }),
    authorize: async (socketId, channel) => { authorized.push(`${socketId} ${channel}`); return "key123:signature"; },
    onEvent: (event) => events.push(event),
    onState: (state, detail) => states.push([state, detail]),
    socket: (url) => { const socket = new FakeSocket(url); sockets.push(socket); return socket; },
    setTimer: (run, ms) => { const timer = { ms, run, cancelled: false }; timers.push(timer); return { cancel: () => { timer.cancelled = true; } }; },
  });
  return { stream, sockets, events, states, timers, authorized };
}

const CHANNEL = "private-pr_9_triggers";

describe("Composio trigger stream", () => {
  it("subscribes to the project's private channel and delivers events, whole or in chunks", async () => {
    const h = harness();
    h.stream.start();
    await settle();
    const socket = h.sockets[0]!;
    expect(socket.url).toBe("wss://ws-mt1.pusher.com/app/key123?protocol=7&client=js&version=8.4.0&flash=false");
    socket.frame("pusher:connection_established", { socket_id: "123.456", activity_timeout: 120 });
    await settle();
    expect(h.authorized).toEqual([`123.456 ${CHANNEL}`]);
    expect(socket.sent).toEqual([{ event: "pusher:subscribe", data: { auth: "key123:signature", channel: CHANNEL } }]);
    socket.frame("pusher_internal:subscription_succeeded", {}, CHANNEL);
    expect(h.stream.state()).toBe("listening");

    const v3 = { type: "composio.trigger.message", id: "msg_1", data: { title: "PR" }, metadata: { trigger_id: "ti_1", trigger_slug: "GITHUB_PULL_REQUEST_EVENT", connected_account_id: "ca_1" } };
    socket.frame("trigger_to_client", v3, CHANNEL);
    const text = JSON.stringify({ ...v3, id: "msg_2" });
    socket.frame("chunked-trigger_to_client", { id: "c1", index: 1, chunk: text.slice(10), final: true }, CHANNEL);
    socket.frame("chunked-trigger_to_client", { id: "c1", index: 0, chunk: text.slice(0, 10) }, CHANNEL);
    socket.frame("trigger_to_client", v3, "private-someone-else");
    expect(h.events).toEqual([
      { triggerId: "ti_1", triggerSlug: "GITHUB_PULL_REQUEST_EVENT", eventId: "msg_1", payload: { title: "PR" }, accountId: "ca_1" },
      expect.objectContaining({ eventId: "msg_2" }),
    ]);

    socket.frame("pusher:ping", {});
    expect(socket.sent.at(-1)).toEqual({ event: "pusher:pong", data: {} });
  });

  it("goes offline and reconnects after the connection drops, and stops for good when asked", async () => {
    const h = harness();
    h.stream.start();
    await settle();
    h.sockets[0]!.onclose?.({ code: 1006, reason: "" });
    expect(h.stream.state()).toBe("offline");
    const retry = h.timers.find((timer) => timer.ms === 1_000 && !timer.cancelled)!;
    retry.run();
    await settle();
    expect(h.sockets).toHaveLength(2);
    h.stream.stop();
    expect(h.sockets[1]!.closed).toBe(true);
    expect(h.stream.state()).toBe("stopped");
  });

  it("reports a refused channel", async () => {
    const h = harness();
    h.stream.start();
    await settle();
    h.sockets[0]!.frame("pusher:subscription_error", { error: "Forbidden" });
    expect(h.states.at(-1)).toEqual(["offline", "Composio refused the event channel: Forbidden"]);
  });
});

describe("parseTriggerMessage", () => {
  it("reads every payload shape Composio's SDK reads", () => {
    expect(parseTriggerMessage({ type: "github_pull_request_event", log_id: "log_1", data: { trigger_nano_id: "ti_2", connection_nano_id: "ca_2", user_id: "u", title: "x" } }))
      .toEqual({ triggerId: "ti_2", triggerSlug: "GITHUB_PULL_REQUEST_EVENT", eventId: "log_1", payload: { title: "x" }, accountId: "ca_2" });
    expect(parseTriggerMessage({ trigger_name: "SLACK_RECEIVE_MESSAGE", trigger_id: "ti_3", connection_id: "ca_3", payload: { text: "hi" }, log_id: "log_3" }))
      .toEqual({ triggerId: "ti_3", triggerSlug: "SLACK_RECEIVE_MESSAGE", eventId: "log_3", payload: { text: "hi" }, accountId: "ca_3" });
    const legacy = parseTriggerMessage({ appName: "gmail", payload: { subject: "Hi" }, metadata: { nanoId: "ti_4", triggerName: "GMAIL_NEW_GMAIL_MESSAGE" } });
    expect(legacy).toMatchObject({ triggerId: "ti_4", triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE", payload: { subject: "Hi" } });
    expect(legacy!.eventId).toMatch(/^h[0-9a-f]{40}$/);
    expect(parseTriggerMessage({ type: "composio.connected_account.expired", id: "x", data: {}, metadata: {} })).toBeNull();
    expect(parseTriggerMessage("nope")).toBeNull();
  });
});
