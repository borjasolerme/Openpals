// @vitest-environment happy-dom
// The Room panel in a real DOM, where effects run and focus moves: each row's value and write, its pages and Escape.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfigStatus } from "@/state/store";
import type { AppState, Bot, Group } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), config: null as ConfigStatus | null }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return {
    ...original,
    useStore: () => ({ state: { ...original.initialState, bots: fixtureBots, config: fixture.config } as AppState, dispatch: fixture.dispatch }),
  };
});
vi.mock("@/lib/interface-mode", () => ({ useAdvancedMode: () => false, readAdvancedMode: () => false, setAdvancedMode: vi.fn() }));
vi.mock("../DesktopCapabilities", async (importOriginal) => ({
  ...await importOriginal<typeof import("../DesktopCapabilities")>(),
  useCaptionChrome: () => ({ dragProps: {}, padClass: "" }),
  useDesktopCapabilities: () => ({ capabilities: { host: { homeDir: "/Users/ada" } }, ready: true }),
}));
vi.mock("../Avatar", () => ({ BotAvatar: () => null, MascotAvatar: () => null }));

const bot = (id: string, name: string): Bot => ({
  id, threadId: `${id}-thread`, name, title: "", description: "", color: "green",
  notifications: true, unread: false, busy: false, messages: [], modelSelection: { instanceId: "test", model: "m" },
});
const fixtureBots = [bot("lead", "Desk Manager"), bot("bench", "Vendor Bench"), bot("paper", "Paperwork"), bot("match", "Matcher")];

const { RoomPanel } = await import("./RoomPanel");

const room = (patch: Partial<Group> = {}): Group => ({
  id: "desk", threadId: "desk-thread", name: "Desk HQ", description: "The recruiting desk", memberIds: fixtureBots.map((b) => b.id),
  defaultResponder: { kind: "member", botId: "lead" }, bulletin: "Hand out the work here.\nKeep it short.",
  unread: false, createdAt: 1, setupCompletedAt: 1, messages: [],
  ...patch,
});
const jev = (enabled: boolean) => ({ rooms: { turnTimeoutMinutes: 5 }, decider: { provider: "jev", configured: enabled, enabled, jobs: { roomRouting: true } } } as ConfigStatus);

let host: HTMLDivElement;
let root: Root;
const onClose = vi.fn();
const render = (group: Group) => flushSync(() => root.render(createElement(RoomPanel, { group, onClose })));
const settle = async () => {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T & HTMLElement>(selector);
const click = (element: Element | null) => {
  if (!element) throw new Error("nothing to click");
  flushSync(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
};
const press = (element: Element | null, key: string, init: KeyboardEventInit = {}) => {
  if (!element) throw new Error("nothing to press");
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  flushSync(() => element.dispatchEvent(event));
  return event;
};
const type = (field: HTMLTextAreaElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
  flushSync(() => field.dispatchEvent(new Event("input", { bubbles: true })));
};
const rowValue = (selector: string) => $(selector)?.querySelector("span.truncate")?.textContent ?? null;
const page = () => $("[data-panel-page-view]")?.getAttribute("data-panel-page-view") ?? null;
const patches = () => fixture.dispatch.mock.calls.map(([action]) => action).filter((action) => action.type === "patchGroup");

beforeEach(() => {
  fixture.dispatch.mockReset();
  fixture.config = jev(true);
  document.documentElement.dataset.reducedMotion = "true";
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  onClose.mockReset();
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("the Room panel's card", () => {
  it("shows the room's faces, name and description, then who responds, the folder and the instructions, with its library and members as tabs", () => {
    render(room());
    expect($("#room-panel-title")?.textContent).toBe("Desk HQ");
    expect($("[data-room-panel]")?.textContent).toContain("The recruiting desk");
    expect(rowValue('[data-panel-page="responder"]')).toBe("Desk Manager");
    expect(rowValue('[data-panel-page="folder"]')).toBe("Its own folder");
    expect($('[data-panel-edit="instructions"]')?.textContent).toContain("Hand out the work here.");
    expect($('[data-panel-edit="instructions"]')?.textContent).not.toContain("Keep it short.");
    expect([...document.querySelectorAll("[data-panel-tab]")].map((tab) => tab.textContent)).toEqual(["Details", "Library", "Members"]);
    expect($('[data-testid="room-more"]')).not.toBeNull();
  });

  it("names each way a room can answer, and the folder by its last part", () => {
    render(room({ defaultResponder: { kind: "auto", fallbackBotId: "lead" }, cwd: "/Users/ada/code/recruiting/" }));
    expect(rowValue('[data-panel-page="responder"]')).toBe("Openpals decides");
    expect(rowValue('[data-panel-page="folder"]')).toBe("recruiting");
    render(room({ defaultResponder: { kind: "everyone" } }));
    expect(rowValue('[data-panel-page="responder"]')).toBe("Everyone");
    render(room({ defaultResponder: { kind: "mentions" }, bulletin: "" }));
    expect(rowValue('[data-panel-page="responder"]')).toBe("Only who I @mention");
    expect($('[data-panel-edit="instructions"]')?.textContent).toContain("Tell the bots what this room is for");
  });
});

describe("Who responds", () => {
  it("lists each member, then Openpals choosing, everyone and mentions only, and writes what the header picker writes", async () => {
    render(room());
    click($('[data-panel-page="responder"]'));
    await settle();
    expect(page()).toBe("responder");
    const choices = [...document.querySelectorAll("[data-panel-choice]")].map((row) => [row.getAttribute("data-panel-choice"), row.textContent, row.getAttribute("aria-checked")]);
    expect(choices).toEqual([
      ["member:lead", "Desk Manager", "true"],
      ["member:bench", "Vendor Bench", "false"],
      ["member:paper", "Paperwork", "false"],
      ["member:match", "Matcher", "false"],
      ["auto", "Let Openpals choose", "false"],
      ["everyone", "Everyone", "false"],
      ["mentions", "Only who I @mention", "false"],
    ]);
    click($('[data-panel-choice="auto"]'));
    click($('[data-panel-choice="member:bench"]'));
    click($('[data-panel-choice="everyone"]'));
    click($('[data-panel-choice="mentions"]'));
    click($('[data-panel-choice="member:lead"]'));
    expect(patches()).toEqual([
      { type: "patchGroup", groupId: "desk", patch: { defaultResponder: { kind: "auto", fallbackBotId: "lead" } } },
      { type: "patchGroup", groupId: "desk", patch: { defaultResponder: { kind: "member", botId: "bench" } } },
      { type: "patchGroup", groupId: "desk", patch: { defaultResponder: { kind: "everyone" } } },
      { type: "patchGroup", groupId: "desk", patch: { defaultResponder: { kind: "mentions" } } },
    ]);
  });

  it("says who answers instead while Jev is off", async () => {
    fixture.config = jev(false);
    render(room({ defaultResponder: { kind: "auto", fallbackBotId: "paper" } }));
    click($('[data-panel-page="responder"]'));
    await settle();
    expect($('[data-panel-choice="auto"]')?.textContent).toBe("Let Openpals chooseJev is off, so plain messages go to Paperwork; @mentions override this");
    expect($('[data-panel-choice="auto"]')?.getAttribute("aria-checked")).toBe("true");
  });
});

describe("Working folder", () => {
  it("opens a page with the room's folder picker", async () => {
    render(room());
    click($('[data-panel-page="folder"]'));
    await settle();
    expect(page()).toBe("folder");
    expect($("[data-room-working-folder]")).not.toBeNull();
    expect($("h2")?.textContent).toBe("Working folder");
  });
});

describe("Instructions", () => {
  const field = () => $<HTMLTextAreaElement>('[data-panel-row="instructions"] textarea');

  it("edits in place and saves once with Done", async () => {
    render(room());
    click($('[data-panel-edit="instructions"]'));
    expect(field()?.value).toBe("Hand out the work here.\nKeep it short.");
    type(field()!, "Hand out the work here.");
    click($('[data-panel-done="instructions"]'));
    await settle();
    expect(field()).toBeNull();
    expect(patches()).toEqual([{ type: "patchGroup", groupId: "desk", patch: { bulletin: "Hand out the work here." } }]);
    expect(document.activeElement?.getAttribute("data-panel-edit")).toBe("instructions");
  });

  it("saves on ⌘↩ and on blur", async () => {
    render(room());
    click($('[data-panel-edit="instructions"]'));
    type(field()!, "New brief");
    press(field(), "Enter", { metaKey: true });
    await settle();
    expect(field()).toBeNull();
    click($('[data-panel-edit="instructions"]'));
    type(field()!, "Blurred brief");
    flushSync(() => field()!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(patches().map((action) => action.patch)).toEqual([{ bulletin: "New brief" }, { bulletin: "Blurred brief" }]);
  });

  it("drops the draft on Escape and keeps the panel open", async () => {
    render(room());
    click($('[data-panel-edit="instructions"]'));
    type(field()!, "Never mind");
    const escape = press(field(), "Escape");
    await settle();
    expect(escape.defaultPrevented).toBe(true);
    expect(field()).toBeNull();
    expect(patches()).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Members", () => {
  const members = () => [...document.querySelectorAll("[data-room-member]")].map((row) => row.getAttribute("data-room-member"));
  const saved = () => patches().at(-1)?.patch.memberIds;

  it("removes one only after a second click, and Escape keeps it", () => {
    render(room());
    click($('[data-panel-tab="members"]'));
    expect(members()).toEqual(["lead", "bench", "paper", "match"]);
    click($('[aria-label="Remove Paperwork"]'));
    expect(patches()).toEqual([]);
    expect(press($('[role="alertdialog"] button'), "Escape").defaultPrevented).toBe(true);
    expect($('[role="alertdialog"]')).toBeNull();
    click($('[aria-label="Remove Paperwork"]'));
    click($('[role="alertdialog"]')!.querySelectorAll("button")[1]!);
    expect(saved()).toEqual(["lead", "bench", "match"]);
  });

  it("adds a bot that is not in the group yet, and never leaves it empty", () => {
    render(room({ id: "small", memberIds: ["lead"] }));
    click($('[data-panel-tab="members"]'));
    expect($('[aria-label="Remove Desk Manager"]')).toBeNull();
    click($("[data-room-add-member]"));
    expect([...$("[data-room-adding]")!.querySelectorAll("li")].map((row) => row.textContent)).toEqual(["Vendor Bench", "Paperwork", "Matcher"]);
    click($('[aria-label="Add Matcher"]'));
    expect(saved()).toEqual(["lead", "match"]);
  });

  it("opens the bot's own chat, and comes back to the tab it was left on", () => {
    render(room());
    click($('[data-panel-tab="members"]'));
    click($('[data-room-member="bench"] button'));
    expect(fixture.dispatch).toHaveBeenLastCalledWith({ type: "select", id: "bench" });
    flushSync(() => root.unmount());
    root = createRoot(host);
    render(room());
    expect($('[role="tab"][aria-selected="true"]')?.getAttribute("data-panel-tab")).toBe("members");
    click($('[data-panel-tab="details"]'));
  });
});

describe("a page inside the panel", () => {
  it("has its title and a way back in the header, and Escape returns to the row that opened it", async () => {
    render(room());
    await settle();
    click($('[data-panel-page="responder"]'));
    await settle();
    expect($("h2")?.textContent).toBe("Who responds");
    expect(document.activeElement?.hasAttribute("data-panel-back")).toBe(true);
    expect(press(document.activeElement, "Escape").defaultPrevented).toBe(true);
    await settle();
    expect(page()).toBeNull();
    expect(document.activeElement?.getAttribute("data-panel-page")).toBe("responder");
    expect(press(document.activeElement, "Escape").defaultPrevented).toBe(false);
  });

  it("closes the panel from the ✕", () => {
    render(room());
    click($("[data-panel-close]"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
