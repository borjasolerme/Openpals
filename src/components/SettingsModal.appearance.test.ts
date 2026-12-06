import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { SendKey } from "@/lib/send-key";
import { en, locales } from "@/locales";
import type { AppSettingsSection } from "@/state/store-types";
import type { Switch } from "./SettingsPrimitives";
import { SECTIONS, sectionMatches, SettingsModal } from "./SettingsModal";

const fixture = vi.hoisted(() => ({
  section: "appearance" as AppSettingsSection,
  showRunCard: true,
  setShowRunCard: vi.fn(),
  toolsLayout: "rows" as "rows" | "toolbar",
  setSidebarToolsLayout: vi.fn(),
  notificationSounds: true,
  setNotificationSounds: vi.fn(),
  setNotificationFeed: vi.fn(),
  sendKey: "enter" as SendKey,
  setSendKey: vi.fn(),
  colorUserBubbles: false,
  setColorUserBubbles: vi.fn(),
  advancedMode: false,
  setAdvancedMode: vi.fn(),
  api: vi.fn(),
  dispatch: vi.fn(),
  switches: [] as ComponentProps<typeof Switch>[],
}));
vi.mock("./DesktopCapabilities", () => ({ useDesktopCapabilities: () => ({ capabilities: { host: { platform: "darwin" } } }) }));

vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  api: fixture.api,
  useStore: () => ({ state: { appSettingsSection: fixture.section, instances: [], bots: [] }, dispatch: fixture.dispatch }),
}));
vi.mock("@/lib/run-card-preferences", () => ({
  useShowRunCard: () => fixture.showRunCard,
  setShowRunCard: fixture.setShowRunCard,
}));
vi.mock("@/lib/sidebar-preferences", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/sidebar-preferences")>(),
  useSidebarToolsLayout: () => fixture.toolsLayout,
  setSidebarToolsLayout: fixture.setSidebarToolsLayout,
}));
vi.mock("@/lib/notification-preferences", () => ({
  useNotificationSounds: () => fixture.notificationSounds,
  setNotificationSounds: fixture.setNotificationSounds,
  useNotificationFeed: () => false,
  setNotificationFeed: fixture.setNotificationFeed,
  useFinishedNotifications: () => true,
  setFinishedNotifications: vi.fn(),
}));
vi.mock("@/lib/send-key", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/send-key")>(),
  useSendKey: () => fixture.sendKey,
  setSendKey: fixture.setSendKey,
}));
vi.mock("@/lib/user-bubble-preference", () => ({
  useColorUserBubbles: () => fixture.colorUserBubbles,
  setColorUserBubbles: fixture.setColorUserBubbles,
}));
vi.mock("@/lib/interface-mode", () => ({
  useAdvancedMode: () => fixture.advancedMode,
  setAdvancedMode: fixture.setAdvancedMode,
}));
vi.mock("./PeopleSection", () => ({ PeopleSection: () => null }));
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

beforeEach(() => {
  vi.clearAllMocks();
  fixture.section = "appearance";
  fixture.showRunCard = true;
  fixture.toolsLayout = "rows";
  fixture.notificationSounds = true;
  fixture.sendKey = "enter";
  fixture.colorUserBubbles = false;
  // these pin the Advanced rail; Simple has its own suite (SettingsModal.simple.test.ts)
  fixture.advancedMode = true;
  fixture.switches = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { documentElement: { dataset: {} } });
  setLocale("en");
});

afterEach(() => {
  vi.unstubAllGlobals();
  setLocale("en");
});

const render = () => renderToStaticMarkup(createElement(SettingsModal));

describe("Settings → Appearance", () => {
  it.each([true, false])("flips Advanced mode from General, first in Advanced and last in Simple, when the switch is %s", (enabled) => {
    fixture.section = "general";
    fixture.advancedMode = enabled;
    const html = render();
    if (enabled) expect(html.indexOf('aria-label="Advanced mode"')).toBeLessThan(html.indexOf("Language"));
    else expect(html.indexOf('aria-label="Advanced mode"')).toBeGreaterThan(html.indexOf("Language"));
    expect(html).toContain('aria-label="Advanced mode"');
    expect(html).toContain("Nothing is deleted either way");
    const toggle = fixture.switches.find((props) => props["aria-label"] === "Advanced mode")!;
    expect(toggle.checked).toBe(enabled);
    toggle.onClick!({} as never);
    expect(fixture.setAdvancedMode).toHaveBeenCalledWith(!enabled);
    expect(fixture.api).not.toHaveBeenCalled();
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });


  it("does not repeat the Advanced mode switch in Appearance on this computer", () => {
    expect(render()).not.toContain('aria-label="Advanced mode"');
  });


  it("does not repeat the app language in Appearance on this computer", () => {
    expect(render()).not.toContain('aria-label="App language"');
  });

  it("groups skins and pinned bots, with no thread switch and no chat rows", () => {
    const html = render();
    expect(html).toContain('<option value="appearance" selected="">Appearance</option>');
    expect(html).toContain("Midnight");
    expect(html).not.toContain('aria-label="Show threads"');
    expect(html).toContain('aria-label="Pinned bots as circles"');
    expect(html).toContain('aria-label="Universal pins"');
    expect(html).toContain("Keep pinned bots at the top of the sidebar");
    expect(html).toContain("Show pinned bots as large avatars");
    expect(html).not.toContain('aria-label="Show tool calls in chat"');
    expect(html).not.toContain('aria-label="Notification sounds"');
    expect(html).not.toContain("Stop after no progress for");
  });


  it.each([true, false])("mutes notification sounds on this computer only when the switch is %s", (enabled) => {
    fixture.section = "general";
    fixture.notificationSounds = enabled;
    const html = render();
    expect(html).toContain('aria-label="Notification sounds"');
    expect(html).toContain("keep the banners but lose the chime");
    const toggle = fixture.switches.find((props) => props["aria-label"] === "Notification sounds")!;
    expect(toggle.checked).toBe(enabled);
    toggle.onClick!({} as never);
    expect(fixture.setNotificationSounds).toHaveBeenCalledWith(!enabled);
    expect(fixture.api).not.toHaveBeenCalled();
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });

  it("has no choice of sidebar density: the sidebar's edge is dragged instead", () => {
    const html = render();
    expect(html).not.toContain("Sidebar density");
    expect(html).not.toContain(">Compact</option>");
    expect(html).not.toContain(">Avatars only</option>");
  });

  it("offers the tools layout row", () => {
    const html = render();
    expect(html).toContain('aria-label="Choose tools layout"');
    expect(html).toContain("Tools layout");
    expect(html).toContain("As a column of avatars, the sidebar always shows icons.");
    expect(html).toContain('<option value="rows" selected="">Rows</option>');
    expect(html).toContain('<option value="toolbar">Toolbar</option>');
    expect(fixture.setSidebarToolsLayout).not.toHaveBeenCalled();
  });

  it("appearance search finds the tools layout row via toolbar", () => {
    const appearance = SECTIONS.find((entry) => entry.id === "appearance")!;
    for (const query of ["toolbar", "tools layout", "footer", "routines", "triggers", "team map"]) {
      expect(sectionMatches(appearance, query)).toBe(true);
    }
  });

  it.each([
    ["enter", "Enter"],
    ["shift-enter", "Shift+Enter"],
    ["mod-enter", "Ctrl+Enter"],
  ] as const)("shows the saved send key (%s) on this device only", (sendKey, label) => {
    fixture.section = "general";
    fixture.sendKey = sendKey;
    const html = render();
    expect(html).toContain("Send messages with");
    expect(html).toContain('aria-label="Send messages with"');
    expect(html).toContain("Choose Shift+Enter or Ctrl+Enter so Enter starts a new line");
    expect(html).toContain("as Japanese input does. Ctrl+Enter sends whichever you choose.");
    expect(html).toContain(`<option value="${sendKey}" selected="">${label}</option>`);
    const options = [...html.matchAll(/<option value="(enter|shift-enter|mod-enter)"[^>]*>([^<]*)</g)].map((match) => [match[1], match[2]]);
    expect(options).toEqual([["enter", "Enter"], ["shift-enter", "Shift+Enter"], ["mod-enter", "Ctrl+Enter"]]);
    expect(fixture.setSendKey).not.toHaveBeenCalled();
    expect(fixture.api).not.toHaveBeenCalled();
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });

  it("asks Japanese speakers in Japanese, with the key named for this computer", () => {
    setLocale("ja");
    fixture.section = "general";
    fixture.sendKey = "shift-enter";
    const html = render();
    expect(html).toContain("メッセージの送信キー");
    expect(html).toContain("日本語入力のように Enter で変換を確定する場合は、Shift+Enter か Ctrl+Enter を選ぶと Enter で改行できます。");
    expect(html).toContain('<option value="enter">Enter</option>');
    expect(html).toContain('<option value="shift-enter" selected="">Shift+Enter</option>');
    expect(html).toContain('<option value="mod-enter">Ctrl+Enter</option>');
  });

  it("finds the send key by the keys' names on every platform", () => {
    const general = SECTIONS.find((section) => section.id === "general")!;
    for (const query of ["enter", "return", "shift+enter", "ctrl+enter", "cmd", "cmd+enter", "⌘", "⌘+enter", "command", "send", "new line", "ime"]) {
      expect(sectionMatches(general, query), query).toBe(true);
    }
  });

  it("offers the notification feed in General, off until chosen", () => {
    fixture.section = "general";
    const html = render();
    expect(html).toContain("Notification feed");
    const toggle = fixture.switches.find((props) => props["aria-label"] === "Show the notification feed")!;
    expect(toggle.checked).toBe(false);
    toggle.onClick!({} as never);
    expect(fixture.setNotificationFeed).toHaveBeenCalledWith(true);
    expect(fixture.api).not.toHaveBeenCalled();
  });

  it("offers the bot-colored message toggle in Appearance, off until chosen", () => {
    const html = render();
    expect(html).toContain("Color my messages");
    expect(html).toContain("bot&#x27;s color");
    expect(html).toContain("Rooms keep the neutral bubble");
    const toggle = fixture.switches.find((props) => props["aria-label"] === "Color my messages with the bot's color")!;
    expect(toggle.checked).toBe(false);
    toggle.onClick!({} as never);
    expect(fixture.setColorUserBubbles).toHaveBeenCalledWith(true);
    expect(fixture.api).not.toHaveBeenCalled();
  });

  it.each([
    ["standard", "Standard"],
    ["wide", "Wide"],
    ["full", "Full width"],
  ])("shows the saved chat width (%s) alongside message colors", (width, label) => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "openpals-chat-width" ? width : null });
    const html = render();
    expect(html).toContain('aria-label="Chat width"');
    expect(html).toContain(`<option value="${width}" selected="">${label}</option>`);
    for (const option of ["Standard", "Wide", "Full width"]) expect(html).toContain(`>${option}</option>`);
    expect(html).toContain("Color my messages");
    expect(fixture.api).not.toHaveBeenCalled();
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });

  it("finds chat width and message colors in Appearance", () => {
    const appearance = SECTIONS.find((section) => section.id === "appearance")!;
    for (const query of ["width", "wide", "full width", "bubble", "color"]) {
      expect(sectionMatches(appearance, query), query).toBe(true);
    }
  });

  it("offers the run card visibility toggle in General", () => {
    fixture.section = "general";
    fixture.showRunCard = true;
    const html = render();
    expect(html).toContain('aria-label="Show the run card"');
    expect(html).toContain("This run");
    expect(html).toContain("saving the run as a skill");
    const toggle = fixture.switches.find((props) => props["aria-label"] === "Show the run card")!;
    expect(toggle.checked).toBe(true);
    toggle.onClick!({} as never);
    expect(fixture.setShowRunCard).toHaveBeenCalledWith(false);
    expect(fixture.api).not.toHaveBeenCalled();
    expect(fixture.dispatch).not.toHaveBeenCalled();

    fixture.showRunCard = false;
    render();
    const off = fixture.switches.filter((props) => props["aria-label"] === "Show the run card").at(-1)!;
    expect(off.checked).toBe(false);
    off.onClick!({} as never);
    expect(fixture.setShowRunCard).toHaveBeenLastCalledWith(true);
  });

  it("keeps the profile, language and chat rows in General, without looks, limits or diagnostics", () => {
    fixture.section = "general";
    const html = render();
    expect(html).toContain("Profile");
    expect(html).toContain('aria-label="App language"');
    expect(html).toContain('aria-label="Show tool calls in chat"');
    expect(html).not.toContain('aria-label="Show threads"');
    expect(html).not.toContain('aria-label="Choose tools layout"');
    expect(html).not.toContain("Midnight");
    expect(html).not.toContain("Stop after no progress for");
    expect(html).not.toContain("Automatic recovery");
    expect(html).not.toContain("Diagnostics");
  });

  it("gathers the three limits and automatic recovery on Limits", () => {
    fixture.section = "limits";
    const html = render();
    expect(html).toContain('<option value="limits" selected="">Limits</option>');
    expect(html).toContain("Stop after no progress for");
    expect(html).toContain("Maximum running threads per bot");
    expect(html).toContain("Automatic recovery");
  });

  it("names the version on About, then the tour and diagnostics", () => {
    fixture.section = "about";
    const html = render();
    expect(html).toContain('<option value="about" selected="">About</option>');
    expect(html.indexOf("Replay tour")).toBeGreaterThan(-1);
    expect(html.indexOf("Diagnostics")).toBeGreaterThan(html.indexOf("Replay tour"));
  });


  it("offers full backups in local Settings", () => {
    fixture.section = "backups";
    const html = render();
    expect(html).toContain('<option value="backups" selected="">Backups</option>');
    expect(html).toContain("Export full backup");
    expect(html).toContain('type="file" accept=".openpals-backup,');
    expect(html).toContain("Older team backups and shareable templates");
  });

  it("renders Appearance and its controls in Japanese", () => {
    setLocale("ja");
    const html = render();
    for (const key of [
      "settings.section.appearance", "settings.pinnedCircles.title",
      "settings.universalPins.title", "settings.universalPins.subtitle",
    ] as const) {
      expect(locales.ja[key], key).toBeTruthy();
      expect(locales.ja[key], key).not.toBe(en[key]);
      expect(html, key).toContain(locales.ja[key]!);
    }
  });

  it("uses English fallback for new keys in an incomplete language pack", () => {
    locales.zz = {};
    try {
      setLocale("zz");
      const html = render();
      expect(html).toContain("Appearance");
      expect(html).toContain('aria-label="Pinned bots as circles"');
      expect(html).toContain('aria-label="Universal pins"');
      expect(html).toContain("Keep pinned bots at the top of the sidebar");
      expect(html).toContain("Show pinned bots as large avatars");
    } finally {
      delete locales.zz;
      setLocale("en");
    }
  });


});
