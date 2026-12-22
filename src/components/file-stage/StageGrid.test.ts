// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StageGrid } from "./StageGrid";
import { StageContext, type StageControls, type StageTarget } from "./stage-context";
import { setLocale } from "@/lib/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const headers = ["Month", "Terminal", "Tonnage"];
const rows = [["Jan", "North", "3100"], ["Jan", "South", "3410"], ["Feb", "North", "3260"], ["Feb", "South", "3570"]];
const offerComment = vi.fn<(target: StageTarget | null) => void>();
const showMatches = vi.fn<(count: number | null) => void>();
let host: HTMLDivElement, root: Root;

function controls(overrides: Partial<StageControls>): StageControls {
  return {
    zoom: 1, query: "", match: 0, commenting: false, setCommenting: () => {}, save: {} as StageControls["save"], actions: null, markupSlot: null, bottomRoom: 0,
    showZoom: () => {}, showMatches, showPages: () => {}, offerComment, onKeys: () => {}, joinFrame: () => () => {}, close: () => {}, takeFocus: () => {}, holdPicture: () => {}, jump: null, land: () => {}, ...overrides,
  };
}

async function mount(overrides: Partial<StageControls> = {}, sheet?: string, cells: string[][] = rows) {
  await act(async () => root.render(createElement(StageContext.Provider, { value: controls(overrides) },
    createElement(StageGrid, { label: "figures.csv", names: headers, letters: ["A", "B", "C"], rows: cells, rowNumbers: [2, 3, 4, 5], sheet }))));
}

const grid = () => host.querySelector<HTMLElement>('[role="grid"]')!;
const cell = (text: string) => [...host.querySelectorAll<HTMLElement>('[role="gridcell"]')].find((element) => element.textContent === text)!;
const selected = () => [...host.querySelectorAll('[role="gridcell"][aria-selected="true"]')].map((element) => element.textContent);
const pointerDown = (target: Element, shiftKey = false) =>
  act(async () => { target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, shiftKey })); });
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(async () => { grid().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })); });
const settle = () => act(async () => { vi.advanceTimersByTime(200); });

beforeEach(() => {
  setLocale("en");
  vi.useFakeTimers();
  offerComment.mockClear();
  showMatches.mockClear();
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(800);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("selecting cells to comment on", () => {
  it("offers one clicked cell by its address", async () => {
    await mount();
    await pointerDown(cell("3410"));
    await settle();
    expect(selected()).toEqual(["3410"]);
    expect(offerComment).toHaveBeenLastCalledWith(expect.objectContaining({ place: "cell C3", text: "3410" }));
  });

  it("offers a block from the first cell to a Shift-clicked one, as tab-separated lines", async () => {
    await mount();
    await pointerDown(cell("North"));
    await pointerDown(cell("3410"), true);
    await settle();
    expect(selected()).toEqual(["North", "3100", "South", "3410"]);
    expect(offerComment).toHaveBeenLastCalledWith(expect.objectContaining({ place: "cells B2:C3", text: "North\t3100\nSouth\t3410" }));
  });

  it("names the sheet when the file has several", async () => {
    await mount({}, "Figures");
    await pointerDown(cell("3260"));
    await settle();
    expect(offerComment).toHaveBeenLastCalledWith(expect.objectContaining({ place: "sheet Figures, cell C4" }));
  });

  it("grows the selection with Shift and the arrow keys and drops it on Escape", async () => {
    await mount();
    await pointerDown(cell("Jan"));
    await press("ArrowRight", { shiftKey: true });
    await press("ArrowDown", { shiftKey: true });
    expect(selected()).toEqual(["Jan", "North", "Jan", "South"]);
    await press("Escape");
    await settle();
    expect(selected()).toEqual([]);
    expect(offerComment).toHaveBeenLastCalledWith(null);
  });

  it("copies the selected cells", async () => {
    await mount();
    await pointerDown(cell("North"));
    await pointerDown(cell("3410"), true);
    const data = new Map<string, string>();
    const copy = Object.assign(new Event("copy", { bubbles: true, cancelable: true }), { clipboardData: { setData: (type: string, text: string) => data.set(type, text) } });
    await act(async () => { grid().dispatchEvent(copy); });
    expect(data.get("text/plain")).toBe("North\t3100\nSouth\t3410");
    expect(copy.defaultPrevented).toBe(true);
  });
});

describe("finding in the grid", () => {
  it("counts the cells that hold the query, whatever its case, and marks the current one apart", async () => {
    await mount({ query: "north", match: 1 });
    expect(showMatches).toHaveBeenLastCalledWith(2);
    const found = [...host.querySelectorAll<HTMLElement>("[data-found]")];
    expect(found.map((element) => element.textContent)).toEqual(["North", "North"]);
    expect(found.map((element) => element.dataset.found)).toEqual(["", "active"]);
  });

  it("marks nothing without a query", async () => {
    await mount();
    expect(showMatches).toHaveBeenLastCalledWith(0);
    expect(host.querySelector("[data-found]")).toBeNull();
  });
});

describe("links in cells", () => {
  const linked = [["Jan", "source: https://news.test/a.", "3100"], ...rows.slice(1)];

  it("shows web addresses as links that open apart and stay out of the tab order", async () => {
    await mount({}, undefined, linked);
    const link = cell("source: https://news.test/a.").querySelector("a")!;
    expect(link.textContent).toBe("https://news.test/a");
    expect(link.getAttribute("href")).toBe("https://news.test/a");
    expect(link.target).toBe("_blank");
    expect(link.tabIndex).toBe(-1);
  });

  it("opens the selected cell's link on Enter", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    await mount({}, undefined, linked);
    await pointerDown(cell("Jan"));
    await press("Enter");
    expect(open).not.toHaveBeenCalled();
    await press("ArrowRight");
    await press("Enter");
    expect(open).toHaveBeenCalledWith("https://news.test/a", "_blank", "noopener,noreferrer");
  });

  it("extends the selection instead of opening a Shift-clicked link", async () => {
    await mount({}, undefined, linked);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true });
    await act(async () => { cell("source: https://news.test/a.").querySelector("a")!.dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(true);
  });
});

describe("going back to commented cells", () => {
  it("shows where they are without selecting them", async () => {
    const land = vi.fn();
    await mount({ jump: { text: "North\t3100", spot: { cells: { anchor: { row: 0, column: 1 }, focus: { row: 0, column: 2 } } } }, land });
    await settle();
    expect(land).toHaveBeenCalled();
    expect(selected()).toEqual([]);
  });
});
