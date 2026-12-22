// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchHit } from "@/lib/search-hit";
import type { AppState } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn(), state: {} as Partial<AppState> }));
vi.mock("@/lib/interface-mode", async (original) => ({ ...await original<typeof import("@/lib/interface-mode")>(), useAdvancedMode: () => false }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/lib/keyboard-shortcuts", async (original) => ({ ...await original<typeof import("@/lib/keyboard-shortcuts")>(), isMacPlatform: () => true }));
vi.mock("@/state/store", async (original) => {
  const store = await original<typeof import("@/state/store")>();
  return { ...store, api: fixture.api, useStore: () => ({ state: { ...store.initialState, ...fixture.state }, dispatch: fixture.dispatch }) };
});

import { testBot, testRoom } from "@/testing/sidebar-dom";
import { CommandPalette, openCommandPalette } from "./CommandPalette";
import { snippetAround } from "./PaletteRow";

let root: Root, host: HTMLDivElement;
let hits: SearchHit[];
const input = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
const rows = () => [...document.querySelectorAll<HTMLElement>("[data-palette-row]")];
const keys = () => rows().map((row) => row.dataset.paletteRow!);
const selected = () => rows().find((row) => row.ariaSelected === "true" || row.getAttribute("aria-selected") === "true")?.dataset.paletteRow;
const press = (key: string, init: KeyboardEventInit = {}) => act(async () => { input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })); });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const type = async (value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(200);
};
const hit = (n: number): SearchHit => ({ botId: "atlas", threadId: "atlas-thread", messageId: `m${n}`, name: "atlas", snippet: `launch plan ${n}`, matchStart: 0, matchLength: 6, role: "bot", at: n }) as unknown as SearchHit;

beforeEach(async () => {
  vi.useFakeTimers();
  hits = [];
  fixture.dispatch.mockReset();
  fixture.api.mockReset().mockImplementation(async (path: string) => ({ hits: hits.slice(0, Number(new URLSearchParams(path.split("?")[1]).get("limit"))) }));
  fixture.state = {
    activeView: "chat", selectedId: "atlas",
    bots: [testBot("atlas", { title: "Launch lead" }), testBot("Zoé", { unread: true }), testBot("old", { hidden: true })],
    groups: [testRoom("team", { memberIds: ["atlas"], tasks: [{ threadId: "team-thread", title: "Current", createdAt: 1 }, { threadId: "pricing", title: "Pricing page", createdAt: 2 }] })],
    routines: [{ id: "r1", botId: "atlas", name: "Morning report" }] as unknown as AppState["routines"],
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(CommandPalette)));
  await act(async () => openCommandPalette());
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("what ⌘K offers", () => {
  it("starts with the chats, open threads and things to do", () => {
    expect(keys().slice(0, 5)).toEqual(["bot:atlas", "bot:Zoé", "room:team", "thread:pricing", "thread:team-thread"]);
    expect(keys()).toContain("action:new-bot");
    expect(keys()).not.toContain("archived:old");
    expect(fixture.api).not.toHaveBeenCalled();
  });

  it.each([
    ["zoe", "bot:Zoé"], ["lead", "bot:atlas"], ["pricing", "thread:pricing"], ["morning", "routine:r1"], ["old", "archived:old"], ["dark", "action:theme-midnight"],
  ])("finds %s first as %s", async (query, key) => {
    await type(query);
    expect(keys()[0]).toBe(key);
  });

  it("finds a settings page and opens it", async () => {
    await type("settings usage");
    const page = keys().find((key) => key.startsWith("settings:"));
    expect(page).toBeDefined();
    await press("Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "toggleAppSettings", open: true }));
    expect(input()).toBeNull();
  });

  it("opens a group's thread", async () => {
    await type("pricing");
    await press("Enter");
    expect(fixture.dispatch.mock.calls.map(([action]) => action)).toEqual([{ type: "select", id: "team" }, { type: "switchGroupTask", groupId: "team", threadId: "pricing" }]);
  });
});

describe("messages in ⌘K", () => {
  const messages = () => keys().filter((key) => key.startsWith("message:"));

  it("come after the rest, three of them until asked for more", async () => {
    hits = Array.from({ length: 20 }, (_, n) => hit(n));
    await type("launch");
    expect(messages()).toHaveLength(3);
    expect(keys().at(-1)).toBe("more");
    await act(async () => rows().at(-1)!.click());
    await wait(200);
    expect(messages()).toHaveLength(20);
    expect(keys()).not.toContain("more");
  });

  it("are all there is for a quoted search, which asks for the words without the quotes", async () => {
    hits = [hit(1), hit(2), hit(3), hit(4)];
    await type('"launch plan"');
    expect(fixture.api).toHaveBeenLastCalledWith("/api/search?q=launch%20plan&limit=12");
    expect(keys()).toEqual(messages());
    expect(messages()).toHaveLength(4);
  });

  it("say so when the search fails, and when nothing is found", async () => {
    const status = () => document.querySelector('[role="dialog"] [role="status"]')!.textContent;
    await type("xyzzy");
    expect(status()).toContain("xyzzy");
    fixture.api.mockRejectedValue(new Error("offline"));
    await type("launch");
    expect(status()).toContain("search");
    expect(keys()).toContain("bot:atlas");
  });

  it("show placeholders only when the search is slow", async () => {
    fixture.api.mockReturnValue(new Promise(() => {}));
    await type("xyzzy");
    expect(document.querySelector("[data-palette-loading]")).toBeNull();
    await wait(500);
    expect(document.querySelector("[data-palette-loading]")).not.toBeNull();
  });
});

describe("⌘K from the keyboard", () => {
  it("moves with the arrows and Ctrl+N and Ctrl+P, around the ends", async () => {
    await press("ArrowDown");
    await press("n", { ctrlKey: true });
    expect(selected()).toBe("room:team");
    await press("p", { ctrlKey: true });
    expect(selected()).toBe("bot:Zoé");
    await press("ArrowUp");
    await press("ArrowUp");
    expect(selected()).toBe(keys().at(-1));
  });

  it("opens the numbered row with ⌘ and its number, shown while ⌘ is held", async () => {
    await press("Meta", { metaKey: true });
    await wait(600);
    expect(rows()[2]!.querySelector("kbd")!.textContent).toMatch(/3$/);
    await press("3", { metaKey: true });
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "select", id: "team" });
  });
});

it("cuts a long message to the words around the match", () => {
  const snippet = `${"x".repeat(100)}launch`;
  const { text, range } = snippetAround({ snippet, matchStart: 100, matchLength: 6 });
  expect(text.length).toBeLessThan(50);
  expect(text.slice(...range)).toBe("launch");
});
