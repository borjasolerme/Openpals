// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SegmentedControl } from "./SegmentedControl";
import { tabPanelProps, Tabs } from "./Tabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;

function Views() {
  const [value, onChange] = useState("a");
  return createElement("div", null,
    createElement(Tabs<string>, { id: "views", label: "Views", value, onChange, options: ["a", "b", "c"].map((id) => ({ value: id, label: id })) }),
    createElement("div", tabPanelProps("views", value), value));
}
function Choice() {
  const [value, onChange] = useState<string | null>(null);
  return createElement(SegmentedControl<string>, {
    label: "Shape", value, onChange, attr: "data-shape",
    options: [{ value: "a", label: "a", disabled: true }, { value: "b", label: "b" }, { value: "c", label: "c" }],
  });
}
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })); });

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Tabs", () => {
  const tabs = () => [...host.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const chosen = () => tabs().find((tab) => tab.getAttribute("aria-selected") === "true")!;

  it("ties the chosen tab to its panel, and is one stop for the Tab key", async () => {
    await act(() => root.render(createElement(Views)));
    const panel = host.querySelector("[role=tabpanel]")!;
    expect(chosen().getAttribute("aria-controls")).toBe(panel.id);
    expect(panel.getAttribute("aria-labelledby")).toBe(chosen().id);
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
  });

  it("moves with the arrows, Home and End, round the ends, and leaves shortcuts alone", async () => {
    await act(() => root.render(createElement(Views)));
    chosen().focus();
    const after = (key: string, init?: KeyboardEventInit) => { press(key, init); return [chosen().textContent, document.activeElement === chosen()]; };
    expect(after("ArrowRight")).toEqual(["b", true]);
    expect(after("ArrowRight", { metaKey: true })).toEqual(["b", true]);
    expect(after("End")).toEqual(["c", true]);
    expect(after("ArrowRight")).toEqual(["a", true]);
    expect(after("ArrowLeft")).toEqual(["c", true]);
    expect(after("Home")).toEqual(["a", true]);
  });
});

describe("SegmentedControl", () => {
  const options = () => [...host.querySelectorAll<HTMLButtonElement>("[role=radio]")];
  const chosen = () => options().find((option) => option.getAttribute("aria-checked") === "true")?.dataset.shape ?? null;

  it("can be reached while nothing is chosen, and skips what cannot be", async () => {
    await act(() => root.render(createElement(Choice)));
    expect(chosen()).toBeNull();
    expect(host.querySelector<HTMLElement>("[aria-hidden]")!.hidden).toBe(true);
    expect(options().map((option) => option.tabIndex)).toEqual([-1, 0, -1]);
    options()[1]!.focus();
    press("ArrowUp");
    expect(chosen()).toBe("c");
    expect(host.querySelector<HTMLElement>("[aria-hidden]")!.hidden).toBe(false);
  });
});
