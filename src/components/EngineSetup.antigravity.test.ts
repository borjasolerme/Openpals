// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { BotEditorStore, type useStore } from "@/state/store";
import type { InstanceInfo } from "@/state/store-types";
import { EngineSetup } from "./EngineSetup";

const antigravity: InstanceInfo = {
  instanceId: "antigravity", driverKind: "antigravityAgent", displayName: "Antigravity",
  models: { default: "gemini", options: [] },
  snapshot: { state: "available", authenticated: false, version: "1.1.1" },
  install: { managed: { label: "Install official Antigravity", downloadBytes: 1024 } },
  authentication: { method: "callback-url", signOut: true },
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    auth: { phase: "pending", flowId: "flow-1", authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth?state=s" },
  }), { status: 200, headers: { "content-type": "application/json" } })));
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** Starts the Google sign-in and returns the "Signing in from another computer?" fold. */
async function startSignIn(ogb: object | undefined): Promise<HTMLDetailsElement> {
  vi.stubGlobal("ogb", ogb === undefined ? undefined : { platform: "linux", openExternal: vi.fn(async () => {}), ...ogb });
  const store = { state: { config: {} }, dispatch: vi.fn(), refreshInstances: vi.fn(async () => {}), refreshModels: vi.fn(async () => {}) } as unknown as ReturnType<typeof useStore>;
  flushSync(() => root.render(createElement(BotEditorStore, { value: store, children: createElement(EngineSetup, { instance: antigravity }) })));
  const button = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Sign in with Google"))!;
  button.click();
  await vi.waitFor(() => expect(host.querySelector("details")).not.toBeNull());
  return host.querySelector("details")!;
}

it("opens the paste-the-redirect step in a browser on the server, where Google's 127.0.0.1 redirect can't reach it", async () => {
  expect((await startSignIn(undefined)).open).toBe(true);
});

it("opens it on this app showing a paired server's page", async () => {
  expect((await startSignIn({ app: { version: "1", ownPage: false } })).open).toBe(true);
});

it("keeps it folded on the person's own computer, where the redirect lands by itself", async () => {
  expect((await startSignIn({ app: { version: "1", ownPage: true } })).open).toBe(false);
});

it("names Google on the sign-in card, never another provider", () => {
  vi.stubGlobal("ogb", { platform: "linux", remoteClient: { active: false } });
  const store = { state: { config: {} }, dispatch: vi.fn(), refreshInstances: vi.fn(async () => {}), refreshModels: vi.fn(async () => {}) } as unknown as ReturnType<typeof useStore>;
  flushSync(() => root.render(createElement(BotEditorStore, { value: store, children: createElement(EngineSetup, { instance: antigravity }) })));
  expect(host.textContent).toContain("Sign in with Google");
  expect(host.textContent).not.toContain("Mistral");
});
