// @vitest-environment happy-dom
import { createElement, type Dispatch } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { failedSends, reloadFailedSends, sendOrKeep } from "@/lib/failed-sends";
import { StoreProvider, useStore } from "./store";
import type { Action, AppState } from "./store-types";

class FixtureEventSource {
  static current: FixtureEventSource;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor() { FixtureEventSource.current = this; }
  close() {}
}

const DRAFT = "group:room:thread";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const message = (text: string) => ({ type: "sendGroup" as const, groupId: "room", threadId: "thread", text, sendId: `send-${text}-0123456789abcdef` });

let network: "up" | "down" | "stuck";
let tries: number;
let posts: { text: string; sendId: string }[];
let state: AppState;
let dispatch: Dispatch<Action>;
let root: Root;
function Probe() {
  ({ state, dispatch } = useStore());
  return null;
}

async function openPage() {
  reloadFailedSends();
  root = createRoot(document.createElement("div"));
  flushSync(() => root.render(createElement(StoreProvider, null, createElement(Probe))));
  FixtureEventSource.current.onopen!();
  FixtureEventSource.current.onmessage!({ data: JSON.stringify({ kind: "hello", resumed: false, cursor: "fixture:0" }) });
  await vi.waitFor(() => expect(state.hydrated).toBe(true));
}

beforeEach(() => {
  localStorage.clear();
  network = "up";
  tries = 0;
  posts = [];
  vi.stubGlobal("EventSource", FixtureEventSource);
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (path.startsWith("/api/bots?")) return json({ bots: [], groups: [{ id: "room", threadId: "thread", name: "Room", memberIds: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 1, messages: [] }] });
    if (path === "/api/groups/room/messages") {
      tries++;
      if (network === "stuck") return new Promise<Response>(() => {});
      if (network === "down") throw new TypeError("Failed to fetch");
      const post = JSON.parse(String(init?.body)) as { text: string; sendId: string };
      posts.push(post);
      return json({ ok: true, threadId: "thread", message: { id: `m-${post.text}`, role: "user", kind: "text", text: post.text, at: 1, sendId: post.sendId } }, 202);
    }
    return json({});
  });
});
afterEach(() => {
  flushSync(() => root.unmount());
  vi.unstubAllGlobals();
});

it("sends a room message whose page closed before the server had it, once, when the app opens again", async () => {
  await openPage();
  network = "stuck";
  sendOrKeep(dispatch, DRAFT, message("one"));
  sendOrKeep(dispatch, DRAFT, message("two"));
  await vi.waitFor(() => expect(tries).toBe(2));
  window.dispatchEvent(new Event("pagehide"));
  flushSync(() => root.unmount());

  network = "up";
  await openPage();
  await vi.waitFor(() => expect(failedSends(DRAFT)).toEqual([]));
  expect(posts.map(({ text, sendId }) => ({ text, sendId }))).toEqual([message("one"), message("two")].map(({ text, sendId }) => ({ text, sendId })));
  expect(state.groups[0]!.messages.map((row) => row.id)).toEqual(["m-one", "m-two"]);
});

it("sends what is waiting as soon as the live stream is back", async () => {
  await openPage();
  network = "down";
  sendOrKeep(dispatch, DRAFT, message("one"));
  await vi.waitFor(() => expect(tries).toBe(1));
  const dropped = FixtureEventSource.current;
  dropped.onerror!();
  await vi.waitFor(() => expect(state.connected).toBe(false));
  network = "up";
  await vi.waitFor(() => expect(FixtureEventSource.current).not.toBe(dropped), { timeout: 3_000 });
  FixtureEventSource.current.onopen!();
  await vi.waitFor(() => expect(posts.map((post) => post.text)).toEqual(["one"]), { timeout: 300 });
});
