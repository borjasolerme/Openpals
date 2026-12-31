import { createElement, type Dispatch } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { initialState, StoreProvider, useStore } from "./store";
import { retryLostSends } from "./optimistic-send";
import type { Action } from "./store-types";

const SEND = "/api/bots/bot/messages";
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let send!: Dispatch<Action>;

function mount(request: typeof fetch) {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("window", {});
  let dispatch!: Dispatch<Action>;
  function Capture() { dispatch = useStore().dispatch; return null; }
  renderToStaticMarkup(createElement(StoreProvider, null, createElement(Capture)));
  send = dispatch;
  return (onError: () => void) => dispatch({ type: "send", botId: "bot", threadId: "thread", text: "say ok6", sendId: "send-0123456789abcdef", onError });
}
afterEach(() => { initialState.bots = []; vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("asks again with the same sendId when a send's answer is lost, and never gives a delivered message back", async () => {
  const bodies: string[] = [];
  const requests = vi.fn<typeof fetch>(async (path, init) => {
    if (path !== SEND) return response({});
    bodies.push(String(init?.body));
    if (bodies.length === 1) throw new TypeError("Failed to fetch");
    return response({ threadId: "thread", message: { id: "m1", role: "user", kind: "text", text: "say ok6", at: 1, sendId: "send-0123456789abcdef" } }, 202);
  });
  const onError = vi.fn();
  mount(requests)(onError);
  await flush();
  await vi.advanceTimersByTimeAsync(5_000);
  await flush();
  expect(bodies).toHaveLength(2);
  expect(JSON.parse(bodies[1]!).sendId).toBe(JSON.parse(bodies[0]!).sendId);
  expect(onError).not.toHaveBeenCalled();
});

it("still gives the draft back when the server refuses the send", async () => {
  const requests = vi.fn<typeof fetch>(async (path) => path === SEND ? response({ error: "no" }, 409) : response({}));
  const onError = vi.fn();
  mount(requests)(onError);
  await flush();
  expect(requests.mock.calls.filter(([path]) => path === SEND)).toHaveLength(1);
  expect(onError).toHaveBeenCalledOnce();
});

it("keeps asking a send that failed across a network switch until the network is back", async () => {
  const bodies: string[] = [];
  const requests = vi.fn<typeof fetch>(async (path, init) => {
    if (path !== SEND) return response({});
    bodies.push(String(init?.body));
    if (bodies.length < 4) throw new TypeError("Failed to fetch");
    return response({ threadId: "thread", message: { id: "m1", role: "user", kind: "text", text: "say ok6", at: 1, sendId: "send-0123456789abcdef" } }, 202);
  });
  const onError = vi.fn();
  mount(requests)(onError);
  await flush();
  await vi.advanceTimersByTimeAsync(14_000);
  await flush();
  expect(bodies).toHaveLength(4);
  expect(JSON.parse(bodies[3]!).sendId).toBe(JSON.parse(bodies[0]!).sendId);
  expect(onError).not.toHaveBeenCalled();
});

const ROOM = "/api/groups/room/messages";
const receipt = (body: string) => {
  const { sendId, text } = JSON.parse(body) as { sendId: string; text: string };
  return response({ threadId: "thread", message: { id: `m-${sendId}`, role: "user", kind: "text", text, at: 1, sendId } }, 202);
};

/** A server behind a network that is down until `up`; `posts` are the texts it was sent, in order. */
function flakyNetwork(down: () => Promise<Response> = async () => { throw new TypeError("Failed to fetch"); }) {
  const network = { up: false, posts: [] as string[], got: [] as string[] };
  const request = vi.fn<typeof fetch>(async (path, init) => {
    if (path !== SEND && path !== ROOM) return response({});
    const body = String(init?.body), { text } = JSON.parse(body) as { text: string };
    network.posts.push(text);
    if (!network.up) return down();
    network.got.push(text);
    return receipt(body);
  });
  mount(request);
  return network;
}
const write = (type: "send" | "sendGroup", text: string) => {
  const onError = vi.fn(), onAccepted = vi.fn();
  const message = { text, threadId: "thread", sendId: `send-${text}-0123456789abcdef`, onError, onAccepted };
  send(type === "send" ? { type, botId: "bot", ...message } : { type, groupId: "room", ...message });
  return { onError, onAccepted };
};

it.each(["send", "sendGroup"] as const)("%s: tries again when the network fails, and says once that the server has it", async (type) => {
  const network = flakyNetwork();
  const one = write(type, "one");
  await flush();
  network.up = true;
  await vi.advanceTimersByTimeAsync(1_000);
  await flush();
  expect(network.posts).toEqual(["one", "one"]);
  expect(one.onAccepted).toHaveBeenCalledOnce();
  expect(one.onError).not.toHaveBeenCalled();
});

it.each(["send", "sendGroup"] as const)("%s: messages written while the server is away go in order the moment it is back", async (type) => {
  const network = flakyNetwork();
  for (const text of ["one", "two", "three"]) { write(type, text); await flush(); }
  expect(network.posts).toEqual(["one"]);
  await vi.advanceTimersByTimeAsync(5_000);
  await flush();
  network.up = true;
  retryLostSends();
  await flush();
  expect(network.got).toEqual(["one", "two", "three"]);
});

it("holds nothing behind a message that is only slow", async () => {
  const network = flakyNetwork(() => new Promise(() => {}));
  write("send", "one");
  await flush();
  network.up = true;
  write("send", "two");
  await flush();
  expect(network.got).toEqual(["two"]);
});

it("gives up in about four minutes on every message waiting, and says they were lost, not refused", async () => {
  flakyNetwork();
  const one = write("sendGroup", "one"), two = write("sendGroup", "two");
  await flush();
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  await flush();
  expect(one.onError).toHaveBeenCalledExactlyOnceWith(true);
  expect(two.onError).toHaveBeenCalledExactlyOnceWith(true);
});

it("takes a proxy's own error page as no answer, and the server's as a refusal", async () => {
  const network = flakyNetwork(async () => new Response("<h1>Bad gateway</h1>", { status: 502 }));
  write("send", "one");
  await flush();
  network.up = true;
  retryLostSends();
  await flush();
  expect(network.got).toEqual(["one"]);

  const refusing = flakyNetwork(async () => response({ error: "Workspace sign-in is unavailable." }, 503));
  const two = write("send", "two");
  await flush();
  retryLostSends();
  await flush();
  expect(refusing.posts).toEqual(["two"]);
  expect(two.onError).toHaveBeenCalledExactlyOnceWith(false);
});
