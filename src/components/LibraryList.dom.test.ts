// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LibraryItem } from "../../shared/library";

const fixture = vi.hoisted(() => ({ api: vi.fn(), land: vi.fn(), stage: vi.fn() }));
vi.mock("@/state/api", async (original) => ({ ...await original<typeof import("@/state/api")>(), api: fixture.api }));
vi.mock("@/lib/open-message", () => ({ landOnMessage: fixture.land }));
vi.mock("@/lib/file-stage", async (original) => ({ ...await original<typeof import("@/lib/file-stage")>(), openFileStage: fixture.stage }));
vi.mock("@/state/store", async (original) => ({ ...await original<typeof import("@/state/store")>(), useStore: () => ({ state: { bots: [], groups: [] }, dispatch: vi.fn() }) }));

import { LibraryList } from "./LibraryList";

const made = (name: string, minutes: number, extra: Partial<LibraryItem> = {}): LibraryItem =>
  ({ key: name, kind: "file", name, path: `/w/${name}`, at: Date.now() - 40 * 86_400_000 - minutes * 60_000, threadId: "t", messageId: `m-${name}`, ...extra });
let host: HTMLDivElement, root: Root, items: LibraryItem[];
const shown = vi.fn();
const draw = async (version = "1") => act(async () => root.render(createElement(LibraryList, { owner: { kind: "bots", id: "b" }, version, empty: "Nothing here", onShown: shown })));
const names = () => [...host.querySelectorAll("[data-library-item]")].map((row) => row.getAttribute("data-library-item"));
const row = (name: string) => host.querySelector<HTMLElement>(`[data-library-item="${name}"]`)!;
const search = async (text: string) => {
  const field = host.querySelector("input")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
  await act(async () => { field.dispatchEvent(new Event("input", { bubbles: true })); });
};

beforeEach(() => {
  vi.clearAllMocks();
  items = [...[1, 2, 3, 4, 5, 6].map((n) => made(`doc-${n}.md`, n)), made("Tracker", 9, { kind: "app", path: undefined })];
  fixture.api.mockImplementation(async (_path: string, init?: RequestInit) => (init?.method === "PUT" ? {} : { items }));
  fixture.land.mockResolvedValue(undefined);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("shows the first five of a group, the rest when asked, and what a search finds", async () => {
  await draw();
  expect(names()).toHaveLength(5);
  await act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === "Show 2 more")!.click());
  expect(names()).toHaveLength(7);
  await search("doc-6");
  expect(names()).toEqual(["doc-6.md"]);
  await search("nothing like it");
  expect(host.textContent).toContain("No matching results");
  await act(async () => { host.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
  expect(host.querySelector("input")!.value).toBe("");
  await act(async () => host.querySelector<HTMLButtonElement>("[data-library-filter=app]")!.click());
  expect(names()).toEqual(["Tracker"]);
});

it("stars at once, and takes the star back when it could not be kept", async () => {
  await draw();
  const press = () => act(async () => row("doc-3.md").querySelector<HTMLButtonElement>("[aria-pressed]")!.click());
  await press();
  expect(fixture.api).toHaveBeenLastCalledWith("/api/bots/b/library/star", { method: "PUT", body: JSON.stringify({ key: "doc-3.md", starred: true }) });
  expect(names()[0]).toBe("doc-3.md");
  fixture.api.mockRejectedValueOnce(new Error("offline"));
  await press();
  expect(row("doc-3.md").querySelector("[aria-pressed]")!.getAttribute("aria-pressed")).toBe("true");
  expect(host.querySelector("[role=alert]")!.textContent).toBe("offline");
});

it("opens a file beside the chat and an app where it was sent", async () => {
  await draw();
  await act(async () => row("doc-1.md").querySelector("button")!.click());
  expect(fixture.stage).toHaveBeenCalledWith({ path: "/w/doc-1.md", name: "doc-1.md", message: { threadId: "t", messageId: "m-doc-1.md" } }, expect.anything());
  await act(async () => host.querySelector<HTMLButtonElement>("[data-library-filter=app]")!.click());
  await act(async () => row("Tracker").querySelector("button")!.click());
  expect(fixture.land).toHaveBeenCalledWith({ botId: "b", threadId: "t", messageId: "m-Tracker", onActivePath: true }, expect.anything(), expect.anything());
  expect(shown).toHaveBeenCalledOnce();
});

it("asks again when the conversation moves on, and says so when there is nothing", async () => {
  items = [];
  await draw();
  expect(host.textContent).toBe("Nothing here");
  items = [made("new.md", 0)];
  await draw("2");
  expect(names()).toEqual(["new.md"]);
});
