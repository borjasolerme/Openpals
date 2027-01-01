// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { Message } from "@/state/store-types";

const fx = vi.hoisted(() => ({ computers: [] as Array<Record<string, unknown>>, calls: [] as Array<{ path: string; body?: unknown }>, refuse: null as Error | null }));
vi.mock("@/state/store", () => ({
  api: async (path: string, init?: RequestInit) => {
    fx.calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (path === "/api/work-computers") return { computers: fx.computers };
    if (path === "/api/auth/pairing") return { id: "p", code: "CODE", url: "https://boat.example/pair#code=CODE&lend=1", expiresAt: Date.now() + 60_000 };
    if (path.endsWith("/resume") && fx.refuse) throw fx.refuse;
    return {};
  },
  useStore: () => { throw new Error("outside the app"); },
}));
import { ComputerRequestCard } from "./ComputerRequestCard";

const online = (extra: Record<string, unknown> = {}) => ({
  id: "here", name: "MacBook", platform: "darwin", online: true, busy: false, lent: true, paused: false, screenReady: true,
  lastSeenAt: 0, lastUsedAt: null, scopes: { folders: 0, terminal: false, screen: true }, ...extra,
});
const target = { id: "here", serverName: "Boat", paused: false, state: "online" };
const desktop = (extra: Record<string, unknown> = {}) => {
  let state: Record<string, unknown> = {
    on: false, paused: false, name: "MacBook", device: "Mac", platform: "darwin", lendsScreen: true, folders: [], targets: [],
    screen: { ready: true, lent: true, reason: null, fix: null }, ...extra,
  };
  const answer = (next: Record<string, unknown>) => vi.fn(async () => { state = { ...state, ...next }; return state; });
  const bridge = {
    state: async () => state, onChanged: () => () => {},
    addLink: vi.fn(async () => { state = { ...state, on: true, targets: [target] }; fx.computers = [online()]; return state; }),
    addFolder: answer({ folders: [{ id: "k", name: "Kindle", write: false }] }),
    pauseTarget: answer({ targets: [{ ...target, paused: true }] }), resumeTarget: answer({ targets: [target] }),
  };
  vi.stubGlobal("ogb", { app: { version: "1", ownPage: false }, lending: bridge });
  return bridge;
};

let host: HTMLDivElement;
let root: Root;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
const render = async (connector: Partial<NonNullable<Message["connector"]>> = {}) => {
  await act(async () => root.render(createElement(ComputerRequestCard, {
    botId: "luna", botName: "Luna", threadId: "t",
    message: { id: "m1", role: "bot", kind: "connector", at: 1, connector: { source: "computer", slug: "computer", label: "Your computer", description: "", status: "required", resumeKey: "r", ...connector } },
  })));
  await settle();
};
const button = (text: string) => [...host.querySelectorAll("button")].find((each) => each.textContent?.trim() === text);
const click = async (text: string) => { expect(button(text), text).toBeTruthy(); await act(async () => button(text)!.click()); await settle(); };
const answers = () => fx.calls.filter((call) => call.path.includes("/connector-cards/"));

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  fx.computers = []; fx.calls = []; fx.refuse = null;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("asks first, and a yes lends this computer and answers the bot with no other step", async () => {
  const bridge = desktop();
  await render({ description: "I need your editor." });
  expect(host.textContent).toContain("Use this Mac?");
  expect(host.textContent).toContain("I need your editor.");
  expect(host.textContent).toContain("browsers you are signed in to");
  expect(answers()).toEqual([]);
  await click("Allow");
  expect(bridge.addLink).toHaveBeenCalledExactlyOnceWith("https://boat.example/pair#code=CODE&lend=1");
  await vi.waitFor(() => expect(answers()).toEqual([{ path: "/api/bots/luna/connector-cards/m1/resume", body: { threadId: "t", computerId: "here" } }]));
});

it("still asks when this computer is already connected: another bot's yes is not this one's", async () => {
  const bridge = desktop({ on: true, targets: [target] });
  fx.computers = [online()];
  await render();
  expect(answers()).toEqual([]);
  await click("Allow");
  expect(bridge.addLink).not.toHaveBeenCalled();
  expect(answers()).toHaveLength(1);
});

it("has the person pick the drive before the bot carries on, or go on without it", async () => {
  desktop({ on: true, targets: [target] });
  fx.computers = [online()];
  await render({ files: true });
  await click("Allow");
  expect(host.textContent).toContain("Plug it in by USB and choose it.");
  expect(answers()).toEqual([]);
  await click("Choose");
  expect(answers()).toHaveLength(1);
});

it("says why the bot could not be answered, and asks again", async () => {
  desktop({ on: true, targets: [target] });
  fx.computers = [online()];
  fx.refuse = new Error("MacBook is not connected now.");
  await render();
  await click("Allow");
  expect(host.querySelector("[role=alert]")?.textContent).toBe("MacBook is not connected now.");
  expect(button("Allow")).toBeTruthy();
});

it("sends a no", async () => {
  desktop();
  await render();
  await click("Not now");
  expect(answers()).toEqual([{ path: "/api/bots/luna/connector-cards/m1/dismiss", body: { threadId: "t" } }]);
});

it("in a browser says where to open the chat, and offers a computer that is already connected", async () => {
  fx.computers = [online({ id: "mini", name: "Mac mini" }), online({ id: "off", name: "Old PC", online: false })];
  await render();
  expect(host.textContent).toContain("Use your computer?");
  expect(host.textContent).toContain("Open this chat in Openpals on the computer you want the bot to use.");
  expect(button("Use Old PC")).toBeUndefined();
  await click("Use Mac mini");
  expect(answers()[0]?.body).toEqual({ threadId: "t", computerId: "mini" });
});

it("once connected is one line that pauses and resumes it here", async () => {
  const bridge = desktop({ on: true, targets: [target] });
  await render({ status: "connected", label: "MacBook", computerId: "here", resumed: true });
  expect(host.textContent).toContain("MacBook · Connected");
  await click("Pause");
  expect(bridge.pauseTarget).toHaveBeenCalledWith("here");
  expect(host.textContent).toContain("Paused");
  await click("Resume");
  expect(bridge.resumeTarget).toHaveBeenCalledWith("here");
});
