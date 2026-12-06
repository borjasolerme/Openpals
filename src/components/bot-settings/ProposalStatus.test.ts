import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StoreProvider, api } from "@/state/store";
import type { Bot } from "@/state/store-types";
import { BotEditorContext } from "./BotEditorContext";

const fixture = vi.hoisted(() => ({ bots: [] as Bot[] }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({ state: { ...original.initialState, bots: fixture.bots }, dispatch: vi.fn() }) };
});
vi.mock("../DesktopCapabilities", () => ({
  useDesktopCapabilities: () => ({ capabilities: { host: { homeDir: undefined }, localComputer: {} } }),
}));
vi.mock("@/lib/mcp-servers", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/mcp-servers")>(),
  useMcpServers: () => ({ servers: [] as Array<{ name: string; enabled: boolean }>, error: false, refresh: vi.fn() }),
}));

const { ProposalStatus } = await import("./ProposalStatus");
const { AccessSection } = await import("./AccessSection");
const { PermissionsSection } = await import("./PermissionsSection");
const { VisibilitySection } = await import("./VisibilitySection");

const TEAMMATE_COPY = "A teammate can propose this";
const OWNER_COPY = "Owner-only";

function makeBot(overrides: Partial<Bot> = {}): Bot {
  return {
    id: "bot-1",
    threadId: "thread-1",
    name: "Scout",
    title: "Scout",
    description: "",
    notifications: false,
    color: "green",
    unread: false,
    modelSelection: { instanceId: "local", model: "test-model" },
    messages: [],
    ...overrides,
  };
}

function makeDerived(): ReturnType<typeof import("./useBotSettingsDerived").useBotSettingsDerived> {
  return {
    patch: vi.fn(),
    engine: undefined,
    approvalMode: "ask",
    trustedModesAvailable: false,
    canCoordinate: false,
    canUseConnectedApps: true,
    connectedAppsConfigured: true,
    connectedAppsEnabled: true,
    connectorGrantState: "full",
    canUseBrowser: false,
    desktopBrowser: false,
    browserBlockedOnWindows: false,
    browserFeature: true,
    browserAllowed: true,
    browserEnabled: false,
    browserSelectable: false,
    browserDisabledReason: "The built-in browser needs the Openpals desktop app",
    botRoutines: [],
    activeBotRoutines: 0,
    localSelectable: false,
    localDisabledReason: null,
    activeState: "idle",
    mascotMotion: null,
  } as ReturnType<typeof import("./useBotSettingsDerived").useBotSettingsDerived>;
}

function renderMarker(bot: Bot, kind: "teammate" | "owner") {
  return renderToStaticMarkup(
    createElement(StoreProvider, null, createElement(ProposalStatus, { bot, kind })),
  );
}

describe("ProposalStatus", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
    fixture.bots = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows both markers when the bot has a teammate", () => {
    fixture.bots = [makeBot(), makeBot({ id: "atlas", name: "Atlas" })];
    expect(renderMarker(makeBot(), "teammate")).toContain(TEAMMATE_COPY);
    expect(renderMarker(makeBot(), "owner")).toContain(OWNER_COPY);
  });

  it("hides both markers when the bot has no teammate", () => {
    fixture.bots = [makeBot()];
    expect(renderMarker(makeBot(), "teammate")).toBe("");
    expect(renderMarker(makeBot(), "owner")).toBe("");
  });

  it("hides markers when every other bot is archived", () => {
    fixture.bots = [makeBot(), makeBot({ id: "atlas", hidden: true })];
    expect(renderMarker(makeBot(), "teammate")).toBe("");
  });

  it("hides markers in the new-bot draft editor", () => {
    fixture.bots = [makeBot(), makeBot({ id: "atlas" })];
    const markup = renderToStaticMarkup(createElement(
      BotEditorContext.Provider,
      { value: { request: api, draft: true } },
      createElement(ProposalStatus, { bot: makeBot(), kind: "teammate" }),
    ));
    expect(markup).toBe("");
  });
});

describe("Edit Profile boundary markers in sections", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
    fixture.bots = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it("marks the Access groups: working folder teammate-proposable, works-on owner-only", () => {
    fixture.bots = [makeBot(), makeBot({ id: "atlas" })];
    const markup = renderToStaticMarkup(
      createElement(StoreProvider, null, createElement(AccessSection, { bot: makeBot(), derived: makeDerived() })),
    );
    expect(markup).toContain(
      'Where this bot runs its shell and file tools.</div><div class="mt-1 text-sm leading-snug text-ink-secondary">A teammate can propose this',
    );
    expect(markup).toContain(
      'Where Scout works: Chooses for you</div><div class="mt-1 text-sm leading-snug text-ink-secondary">Owner-only',
    );
    expect(markup).toContain("Inbound triggers wired to this bot.");
  });

  it("shows no Access markers without a teammate", () => {
    fixture.bots = [makeBot()];
    const markup = renderToStaticMarkup(
      createElement(StoreProvider, null, createElement(AccessSection, { bot: makeBot(), derived: makeDerived() })),
    );
    expect(markup).not.toContain(TEAMMATE_COPY);
    expect(markup).not.toContain(OWNER_COPY);
  });

  it("leaves the visibility section without markers even with a teammate", () => {
    fixture.bots = [makeBot(), makeBot({ id: "atlas" })];
    const markup = renderToStaticMarkup(
      createElement(StoreProvider, null, createElement(VisibilitySection, { bot: makeBot() })),
    );
    expect(markup).not.toContain(TEAMMATE_COPY);
    expect(markup).not.toContain(OWNER_COPY);
  });

  it("marks the peer and approval settings owner-only when the bot has a teammate", () => {
    fixture.bots = [makeBot(), makeBot({ id: "atlas" })];
    const markup = renderToStaticMarkup(
      createElement(StoreProvider, null, createElement(PermissionsSection, { bot: makeBot(), derived: makeDerived() })),
    );
    expect(markup).toContain(OWNER_COPY);
    expect(markup).not.toContain(TEAMMATE_COPY);
  });

  it("shows no Permissions markers without a teammate", () => {
    fixture.bots = [makeBot()];
    const markup = renderToStaticMarkup(
      createElement(StoreProvider, null, createElement(PermissionsSection, { bot: makeBot(), derived: makeDerived() })),
    );
    expect(markup).not.toContain(TEAMMATE_COPY);
    expect(markup).not.toContain(OWNER_COPY);
  });
});
