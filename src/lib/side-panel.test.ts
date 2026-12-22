// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SidePanelKind } from "@/state/store-types";
import { clampSidePanelWidth, readSidePanelWidth, rememberedSidePanel, rememberSidePanel, shownSidePanel } from "./side-panel";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(min-width: 768px)" }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the side panel's width", () => {
  it("takes at most half the room, leaves the chat its minimum and never goes under its own", () => {
    expect(clampSidePanelWidth(900, 1200)).toBe(600);
    expect(clampSidePanelWidth(900, 780)).toBe(356);
    expect(clampSidePanelWidth(900, 500)).toBe(300);
    expect(clampSidePanelWidth(100, 1200)).toBe(300);
  });

  it("ignores a saved width it could not have saved", () => {
    localStorage.setItem("openpals-side-panel-width", "12");
    expect(readSidePanelWidth()).toBe(320);
  });
});

describe("the panel that is still open after a restart", () => {
  it("is the bot's or the computer's, never one that answers a question of the moment", () => {
    rememberSidePanel("computer");
    expect(rememberedSidePanel()).toBe("computer");
    rememberSidePanel("activity");
    expect(rememberedSidePanel()).toBeNull();
    rememberSidePanel("settings");
    rememberSidePanel(null);
    expect(rememberedSidePanel()).toBeNull();
  });

  it("is none on a phone, where it would cover the chat", () => {
    rememberSidePanel("settings");
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(rememberedSidePanel()).toBeNull();
  });
});

describe("the panel that can be drawn now", () => {
  const shown = (sidePanel: SidePanelKind | null, patch: Partial<Parameters<typeof shownSidePanel>[0]> = {}) =>
    shownSidePanel({ state: { sidePanel, activeView: "chat" }, bot: { id: "scout" }, group: undefined, advanced: false, notifications: true, ...patch });
  const inRoom = { bot: undefined, group: { id: "desk" } };

  it("is any of a bot's panels while a bot is on screen", () => {
    expect((["settings", "computer", "inspector", "activity"] as const).map((kind) => shown(kind))).toEqual(["settings", "computer", "inspector", "activity"]);
    expect(shown("computer", { bot: undefined })).toBeNull();
  });

  it("is a room's own panel in its chat, in Simple mode only", () => {
    expect(shown("settings", inRoom)).toBe("settings");
    expect(shown("computer", inRoom)).toBeNull();
    expect(shown("settings", { ...inRoom, advanced: true })).toBeNull();
    expect(shown("settings", { ...inRoom, state: { sidePanel: "settings", activeView: "routines" } })).toBeNull();
  });

  it("is the notifications only where they have a place", () => {
    expect(shown("notifications", inRoom)).toBe("notifications");
    expect(shown("notifications", { notifications: false })).toBeNull();
  });
});
