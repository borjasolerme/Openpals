import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale, t } from "@/lib/i18n";
import type { AppSettingsSection } from "@/state/store-types";
import type { Switch } from "./SettingsPrimitives";
import { SECTIONS, SIMPLE_FOLDED, SIMPLE_HIDDEN_SECTIONS, SIMPLE_PAGES, SettingsModal, revealSettingsBlock } from "./SettingsModal";
import { SIMPLE_ADVANCED_ONLY, SimpleLooksPage } from "./SettingsSimplePages";

const fixture = vi.hoisted(() => ({
  section: "general" as AppSettingsSection,
  advancedMode: false,
  config: { features: { browser: false }, browserEngine: { kind: "bundled", installable: true }, composio: { mode: "self" } } as Record<string, unknown>,
  api: vi.fn(),
  dispatch: vi.fn(),
  switches: [] as ComponentProps<typeof Switch>[],
  ownerOrAdmin: null as boolean | null,
}));

vi.mock("./DesktopCapabilities", () => ({ useDesktopCapabilities: () => ({ capabilities: {} }) }));
vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  api: fixture.api,
  useStore: () => ({ state: { appSettingsSection: fixture.section, instances: [], bots: [], config: fixture.config }, dispatch: fixture.dispatch }),
}));
vi.mock("@/lib/interface-mode", () => ({
  useAdvancedMode: () => fixture.advancedMode,
  setAdvancedMode: vi.fn(),
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => fixture.ownerOrAdmin }));
vi.mock("./SettingsPrimitives", async (importOriginal) => {
  const original = await importOriginal<typeof import("./SettingsPrimitives")>();
  return {
    ...original,
    Switch: (props: ComponentProps<typeof Switch>) => {
      fixture.switches.push(props);
      return createElement(original.Switch, props);
    },
  };
});
// Each page's own content has its own tests; here a marker says which ran.
const { marker } = vi.hoisted(() => ({
  marker: (name: string) => () => `MARKER:${name};`,
}));
vi.mock("./EnginesSettings", () => ({ EnginesSettings: marker("engines") }));
vi.mock("./DecisionModelSettings", () => ({ DecisionModelSettings: marker("decisionModel") }));
vi.mock("./keys/KeysPage", () => ({ KeysPage: marker("apiKey") }));
vi.mock("./BotsPlaceSection", () => ({ BotsPlaceSection: marker("place") }));
vi.mock("./CustomDomainSettings", () => ({ CustomDomainSettings: marker("domain") }));
vi.mock("./CompanionSection", () => ({ CompanionSection: () => null }));
vi.mock("./ServerPairingCard", () => ({ ServerPairingCard: () => null }));
vi.mock("./LocalComputerSection", () => ({ LocalComputerSection: marker("computer") }));
vi.mock("./PeopleSection", () => ({ PeopleSection: marker("people") }));
vi.mock("./ActivitySection", () => ({ ActivitySection: marker("activity") }));
vi.mock("./UsageSection", () => ({ UsageSection: marker("usage") }));
vi.mock("./WorkspaceBackupSettings", () => ({ WorkspaceBackupSettings: marker("backups") }));
vi.mock("./RoomTurnTimeoutSettings", () => ({ RoomTurnTimeoutSettings: () => null }));
vi.mock("./ImportSettings", () => ({ ImportSettings: marker("import") }));

const desktop = { ogb: { place: {} } };

beforeEach(() => {
  vi.clearAllMocks();
  fixture.section = "general";
  fixture.advancedMode = false;
  fixture.config = { features: { browser: false }, browserEngine: { kind: "bundled", installable: true }, composio: { mode: "self" } };
  fixture.switches = [];
  fixture.ownerOrAdmin = null;
  fixture.api.mockResolvedValue({});
  vi.stubGlobal("window", desktop);
  vi.stubGlobal("document", { documentElement: { dataset: {} } });
  setLocale("en");
});

afterEach(() => {
  vi.unstubAllGlobals();
  setLocale("en");
});

const render = () => renderToStaticMarkup(createElement(SettingsModal));
const pages = (html: string) => [...html.matchAll(/data-settings-page="([^"]+)"/g)].map((match) => match[1]);
const currentPage = (html: string) => html.match(/data-settings-page="([^"]+)" aria-current="page"/)?.[1];
const blocks = (html: string) => [...html.matchAll(/data-settings-block="([^"]+)"/g)].map((match) => match[1]);
const markers = (html: string) => [...html.matchAll(/MARKER:([^;]+);/g)].map((match) => match[1]);
const groupLabels = (html: string) => [...html.matchAll(/<h3 id="[^"]*" class="[^"]*">([^<]+)<\/h3>/g)].map((match) => match[1]);

/** Where each folded region (`hidden`) starts and ends in the markup. */
function foldedRanges(html: string): Array<[number, number]> {
  return [...html.matchAll(/<div[^>]*\bhidden=""[^>]*>/g)].map((open) => {
    const tags = /<\/?div\b[^>]*>/g;
    tags.lastIndex = open.index! + open[0].length;
    let depth = 1;
    for (let tag = tags.exec(html); tag && depth > 0; tag = depth > 0 ? tags.exec(html) : null) depth += tag[0].startsWith("</") ? -1 : 1;
    return [open.index!, tags.lastIndex];
  });
}
const placement = (html: string, needle: string): "shown" | "folded" | "missing" => {
  const at = html.indexOf(needle);
  if (at < 0) return "missing";
  return foldedRanges(html).some(([from, to]) => at > from && at < to) ? "folded" : "shown";
};
const open = (section: AppSettingsSection) => { fixture.section = section; return render(); };

describe("Settings in Simple mode", () => {

  it("files every Advanced page under one Simple page, or hides it", () => {
    const placed = SIMPLE_PAGES.flatMap((page) => page.sections);
    expect(new Set(placed).size).toBe(placed.length);
    const hidden = SECTIONS.map((entry) => entry.id).filter((id) => !placed.includes(id));
    expect(hidden).toEqual(["decisionModel", "limits", "skills", "backups", "activity", "workspaces", "experimental"]);
    for (const id of hidden) expect(SIMPLE_HIDDEN_SECTIONS).toContain(id);
  });

  it("opens General on Account, then Appearance, Notifications, System and Import, with Advanced mode last as a plain row", () => {
    const html = render();
    expect(currentPage(html)).toBe("general");
    expect(groupLabels(html)).toEqual(["Account", "Appearance", "Notifications", "System", "Import"]);
    expect(blocks(html).at(-1)).toBe("advanced-mode");
    expect([...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].at(-1)?.[0]).toContain('aria-label="Advanced mode"');
    expect(html).toContain("Show every control, including tools for builders. Nothing is deleted either way.");
    expect(html).not.toContain("border-accent-border/40");
    expect(html).toContain("Add your name");
    expect(html).toMatch(/aria-expanded="false" aria-controls="[^"]+"[^>]*>Add<\/button>/);
  });

  it("puts Theme first in General's Appearance, and only the skins behind More looks", () => {
    const html = render();
    const appearance = html.slice(html.indexOf('data-settings-block="appearance"'), html.indexOf(">Notifications<"));
    const order = ['role="radiogroup" aria-label="Theme"', 'aria-label="Color my messages with the bot&#x27;s color"', ">More looks<"]
      .map((needle) => appearance.indexOf(needle));
    expect(order.every((at) => at > -1), String(order)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const looks = renderToStaticMarkup(createElement(SimpleLooksPage, { onBack: () => {} }));
    expect(looks).toContain('data-settings-block="looks"');
  });


  it("keeps the everyday rows and leaves the twelve builder controls to Advanced, where search still points", () => {
    const general = open("general");
    for (const shown of ['aria-label="Color my messages with the bot&#x27;s color"', 'aria-label="Send messages with"',
      'aria-label="Notification sounds"', 'aria-label="Show the notification feed"', 'aria-label="App language"', 'role="radiogroup" aria-label="Theme"']) {
      expect(placement(general, shown), shown).toBe("shown");
    }
    const everyPage = ["general", "engines", "companion", "usage", "about"].map((section) => open(section as AppSettingsSection)).join("");
    for (const gone of ["Effort for new bots", "Defaults for new bots", "Group turns", "MCP calls", "Parallel threads", "Automatic recovery",
      "Chat width", "Pinned bots as circles", "Universal pins", "Tool calls", "This run", "Keep prompt cache warm"]) {
      expect(everyPage, gone).not.toContain(`>${gone}<`);
    }
    expect(SIMPLE_ADVANCED_ONLY).toHaveLength(12);
    expect(SIMPLE_ADVANCED_ONLY.map((key) => t(key))).toEqual(expect.arrayContaining(["Effort for new bots", "Chat width", "Keep prompt cache warm"]));
  });

  it("names this app and its version on About, then the tour and diagnostics", () => {
    const html = open("about");
    expect(html).toMatch(/>Openpals [^<]+<\/div>/);
    for (const shown of ["Replay tour", "Diagnostics"]) expect(placement(html, shown), shown).toBe("shown");
    expect(html).not.toContain("Check for updates");
  });

  it("opens the fold that holds a linked setting: API keys or connecting to a server", () => {
    expect(placement(open("connections"), "MARKER:apiKey;")).toBe("shown");
    expect(placement(open("engines"), "MARKER:apiKey;")).toBe("folded");
    expect(placement(open("remote"), "MARKER:domain;")).toBe("shown");
    expect(placement(open("companion"), "MARKER:domain;")).toBe("folded");
    expect(placement(open("companion"), "MARKER:place;"), "where the bots live is never folded").toBe("shown");
    expect(SIMPLE_FOLDED).toEqual({ connections: "ai-keys", remote: "computer-elsewhere" });
  });

  it("shows the AI page as Your AI, then API keys", () => {
    fixture.section = "engines";
    const html = render();
    expect(currentPage(html)).toBe("ai");
    expect(blocks(html)).toEqual(["engines", "connections"]);
    expect(markers(html).filter((name) => name === "engines" || name === "decisionModel")).toEqual(["engines"]);
    expect(html).toMatch(/aria-expanded="false"[^>]*>[\s\S]*?>API keys</);
    expect(html).not.toContain("API keys and connections");
  });

  it("orders Computer as where your bots live, lending this computer, your devices, their computers, the browser, logins, then Connect from elsewhere", () => {
    fixture.section = "companion";
    const html = render();
    expect(currentPage(html)).toBe("computer");
    expect(blocks(html)).toEqual(["place", "lend", "companion", "computer", "browser", "logins", "elsewhere", "remote"]);
    expect(groupLabels(html)).toEqual(["Your devices", "Your bots’ computers", "Built-in browser"].map((label) => label.replace("’", "&#x27;")));
    expect(html).toContain('aria-label="Enable the built-in browser"');
  });

  it("leads Usage & billing with one usage block, then folds the limits", () => {
    fixture.section = "usage";
    const html = render();
    expect(currentPage(html)).toBe("billing");
    expect(blocks(html)).toEqual(["usage"]);
    expect(placement(html, "MARKER:usage;")).toBe("folded");
  });

  it("shows a hosted workspace's admins People in Account, and leaves Activity to Advanced", () => {
    vi.stubGlobal("window", {});
    fixture.ownerOrAdmin = true;
    fixture.section = "people";
    const html = render();
    expect(pages(html)).toEqual(["general", "ai", "computer", "billing", "about"]);
    expect(currentPage(html)).toBe("general");
    expect(placement(html, "MARKER:people;")).toBe("shown");
    expect(placement(html, "MARKER:activity;")).toBe("missing");
    expect(groupLabels(html)).not.toContain("Activity");
  });


  it.each<[AppSettingsSection, string]>([
    ["general", "general"],
    ["appearance", "general"],
    ["import", "general"],
    ["engines", "ai"],
    ["connections", "ai"],
    ["companion", "computer"],
    ["remote", "computer"],
    ["computer", "computer"],
    ["logins", "computer"],
    ["usage", "billing"],
    ["about", "about"],
  ])("lands a deep link to %s on %s", (section, page) => {
    fixture.section = section;
    const html = render();
    expect(currentPage(html)).toBe(page);
    expect(blocks(html)).toContain(section === "remote" ? "remote" : section);
  });

  it.each<[AppSettingsSection, string]>([
    ["backups", "backups"],
    ["experimental", "skillAuthoring"],
    // The add-a-key suggestion's Add key opens it straight away.
    ["decisionModel", "decisionModel"],
  ])("opens a hidden page (%s) for as long as it is the open one", (section, content) => {
    fixture.section = section;
    const html = render();
    expect(pages(html)).toEqual(["general", "ai", "computer", "billing", "about", section]);
    expect(currentPage(html)).toBe(section);
    if (content === "skillAuthoring") expect(html).toContain("Bots may write their own skills");
    else expect(markers(html)).toContain(content);
  });

  it("scrolls a later section of a stacked page to the top of the scroller alone, and starts a page at its top", () => {
    const block = { getBoundingClientRect: () => ({ top: 500 }) };
    const querySelector = vi.fn(() => block);
    const scroller = { scrollTop: 320, clientHeight: 600, getBoundingClientRect: () => ({ top: 100 }), querySelector };
    revealSettingsBlock(scroller, "connections", 1);
    expect(querySelector).toHaveBeenCalledWith('[data-settings-block="connections"]');
    expect(scroller.scrollTop).toBe(720);
    revealSettingsBlock(scroller, "engines", 0);
    expect(scroller.scrollTop).toBe(0);
    expect(querySelector).toHaveBeenCalledTimes(1);
  });
});

describe("Settings in Advanced mode", () => {
  beforeEach(() => { fixture.advancedMode = true; });

  it("keeps the grouped rail and General, Advanced mode switch first, on the same Settings look as Simple", () => {
    const html = render();
    expect(html).toContain("glass-surface");
    expect(html).toContain('data-settings-look="advanced"');
    expect(html).not.toContain("data-settings-page=");
    expect([...html.matchAll(/data-settings-group="([^"]+)"/g)].map((match) => match[1])).toEqual(["you", "ai", "computers", "account"]);
    expect(html.indexOf('aria-label="Advanced mode"')).toBeLessThan(html.indexOf("Language"));
    expect(html).toContain("Show every technical control on this device");
    expect(html).not.toContain("More settings");
    for (const kept of ['aria-label="Send messages with"', 'aria-label="Effort for new bots"']) {
      expect(placement(html, kept), kept).toBe("shown");
    }
  });

  it("opens About as its own page, and Limits with the tool time limit", () => {
    fixture.section = "about";
    expect(render()).toContain('data-settings-section="about" aria-current="page"');
    fixture.section = "limits";
    const html = render();
    expect(html).toContain('data-settings-section="limits" aria-current="page"');
    expect(placement(html, "Tool time limit")).toBe("shown");
  });
});

describe("the built-in browser switch", () => {
  const browserSwitch = () => fixture.switches.find((props) => props["aria-label"] === "Enable the built-in browser");

  it.each([false, true])("writes features.browser from Devices (advanced: %s)", async (advanced) => {
    fixture.advancedMode = advanced;
    fixture.section = "computer";
    const html = render();
    if (advanced) {
      expect(html.indexOf('aria-label="Enable the built-in browser"')).toBeLessThan(html.indexOf("MARKER:computer;"));
    } else {
      expect(html.indexOf("MARKER:computer;")).toBeLessThan(html.indexOf('aria-label="Enable the built-in browser"'));
    }
    const toggle = browserSwitch()!;
    expect(toggle.checked).toBe(false);
    toggle.onClick!({} as never);
    await vi.waitFor(() => expect(fixture.dispatch).toHaveBeenCalledWith({ type: "configStatus", config: {} }));
    expect(fixture.api).toHaveBeenCalledWith("/api/config", {
      method: "PATCH",
      body: JSON.stringify({ features: { browser: true } }),
    });
  });

  it("is no longer on Experimental, which keeps skill drafting", () => {
    fixture.advancedMode = true;
    fixture.section = "experimental";
    const html = render();
    expect(html).not.toContain('aria-label="Enable the built-in browser"');
    expect(html).toContain("Bots may write their own skills");
    expect(browserSwitch()).toBeUndefined();
  });

  it("is found by searching for the browser under Bot desktops in Advanced", () => {
    const computer = SECTIONS.find((entry) => entry.id === "computer")!;
    const experimental = SECTIONS.find((entry) => entry.id === "experimental")!;
    expect(computer.keywords).toContain("browser");
    expect(experimental.keywords).not.toContain("browser");
  });
});
