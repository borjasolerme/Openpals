// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstanceInfo, Message } from "@/state/store-types";
import { failedTurnTool, type FailedTurnKind } from "../../shared/failed-turn";
import { requestTooLargeMessage } from "../../shared/request-too-large";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), api: vi.fn(async () => ({})) }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, api: fixture.api, useStore: () => ({ state: { ...original.initialState, config: {}, instances: [], bots: [] }, dispatch: fixture.dispatch, refreshInstances: vi.fn(), refreshModels: vi.fn() }) };
});
vi.mock("@/state/store-select", async (importOriginal) => ({ ...await importOriginal<typeof import("@/state/store-select")>(), useStoreDispatch: () => fixture.dispatch }));
vi.mock("./DesktopCapabilities", async (importOriginal) => ({
  ...await importOriginal<typeof import("./DesktopCapabilities")>(),
  useDesktopCapabilities: () => ({ capabilities: { dictation: { available: false }, host: { packaged: true, platform: "other" }, localComputer: { available: false, reasonCode: "x", message: "" } }, ready: true }),
  useCaptionChrome: () => ({}),
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => null }));

const { setLocale } = await import("@/lib/i18n");
const { FailedTurnRow } = await import("./ChatView");

const RENEWAL = "Failed to authenticate: this login reached its time limit and cannot be renewed";
const claude = (authenticated: boolean) => ({
  instanceId: "claude", driverKind: "claudeAgent", displayName: "Claude", snapshot: { state: "available", authenticated },
  install: { command: { darwin: "x", linux: "x", win32: "x" }, signInCommand: "claude /login", server: { package: "x" } },
  authentication: { method: "paste-code" }, models: { default: "sonnet", options: [] },
}) as unknown as InstanceInfo;

let host: HTMLDivElement;
let root: Root;
const onRetry = vi.fn();
const draw = (tool: NonNullable<Message["tool"]>, props: Partial<Parameters<typeof FailedTurnRow>[0]> = {}) =>
  act(async () => root.render(createElement(FailedTurnRow, { tool, engine: claude(true), onRetry, botId: "bot", threadId: "thread", messageAt: 1, ...props })));
const labels = () => [...host.querySelectorAll("button")].map((button) => button.textContent);
const press = (label: string) => act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === label)!.click());

beforeEach(() => {
  setLocale("en");
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("what a failed turn offers", () => {
  it("offers Retry on a row without a kind, as before", async () => {
    await draw(failedTurnTool(RENEWAL));
    expect(labels()).toEqual(["Retry"]);
    expect(host.textContent).toContain(RENEWAL);
  });

  it.each<FailedTurnKind>(["unknown", "overloaded", "stalled", "restarted", "stopped"])("offers Retry after %s", async (kind) => {
    await draw(failedTurnTool("It stopped.", { kind }));
    expect(labels()).toEqual(["Retry"]);
  });

  it("asks to sign in again when the sign-in ended, and offers Retry once the person has gone to do it", async () => {
    await draw(failedTurnTool(RENEWAL, { kind: "sign_in" }));
    expect(labels()).toEqual(["Sign in again"]);
    expect(host.textContent).toContain("Claude's sign-in stopped working.");
    expect(host.querySelector("details")?.textContent).toContain(RENEWAL);
    await press("Sign in again");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "toggleAppSettings", open: true, section: "engines" });
    expect(labels()).toEqual(["Retry"]);
    await press("Retry");
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("puts the sign-in itself in the chat when the app knows the AI is signed out", async () => {
    await draw(failedTurnTool(RENEWAL, { kind: "sign_in" }), { engine: claude(false) });
    expect(host.textContent).toContain("Sign in to Claude");
    expect(labels()).not.toContain("Retry");
  });

  it("offers the usage page for a limit with no known reset, and the reset when it is known", async () => {
    await draw(failedTurnTool("This account has reached its usage limit.", { kind: "usage_limit" }));
    expect(labels()).toEqual(["See usage"]);
    await draw(failedTurnTool("This account has reached its usage limit.", { kind: "usage_limit", limitResetsAt: Date.now() + 3_600_000 }));
    expect(labels()).toEqual([expect.stringMatching(/^Continue at /)]);
    await draw(failedTurnTool("This account has reached its usage limit.", { kind: "usage_limit", limitResetsAt: Date.now() - 1 }));
    expect(labels()).toEqual(["Retry"]);
  });

  it("offers to compact a conversation that no longer fits, then Retry", async () => {
    await draw(failedTurnTool("prompt is too long: 215000 tokens > 200000 maximum", { kind: "context_full" }));
    expect(host.textContent).toContain("This conversation is too long for the AI.");
    await press("Compact now");
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/bot/compact", { method: "POST", body: JSON.stringify({ threadId: "thread" }) });
    expect(labels()).toEqual(["Retry"]);
    await draw(failedTurnTool(requestTooLargeMessage("Flash"), { kind: "context_full" }));
    expect(host.textContent).toContain("too large for Flash");
  });

  it("offers nothing on an older row, which Retry was never on either", async () => {
    await draw(failedTurnTool(RENEWAL, { kind: "sign_in" }), { onRetry: undefined });
    expect(labels()).toEqual([]);
  });
});
