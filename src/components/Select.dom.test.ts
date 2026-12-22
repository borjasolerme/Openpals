// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENU_MOTION_MS } from "./MenuMotion";
import { Select } from "./Select";

let root: Root;
let coarse = false;
const changed = vi.fn();
const outer = vi.fn();

function Fixture() {
  const [value, setValue] = useState("low");
  const option = (id: string, disabled = false) => createElement("option", { key: id, value: id, disabled }, id[0]!.toUpperCase() + id.slice(1));
  return createElement("div", { onKeyDown: (event: { key: string }) => outer(event.key) },
    createElement(Select, { "aria-label": "Effort", value, onChange: (event) => { changed(event.target.value); setValue(event.target.value); } },
      option("low"), option("medium", true), createElement("optgroup", { label: "More" }, option("high"), option("huge"))));
}

beforeEach(async () => {
  coarse = false;
  changed.mockReset();
  outer.mockReset();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: coarse && query === "(pointer: coarse)", media: query, addEventListener() {}, removeEventListener() {} }));
  HTMLElement.prototype.showPopover = () => undefined;
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(Fixture)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
  vi.unstubAllGlobals();
});

const select = () => document.querySelector("select")!;
const gone = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, MENU_MOTION_MS + 20)); });
const list = () => document.querySelector<HTMLElement>('[role="listbox"]');
const current = () => document.getElementById(select().getAttribute("aria-activedescendant") ?? "")?.textContent;
async function press(...keys: string[]) {
  for (const key of keys) await act(async () => { select().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
}
async function click() {
  const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
  await act(async () => { select().dispatchEvent(event); });
  return event;
}

describe("Select's own list", () => {
  it("opens on a press in place of the system's, and a pick reaches onChange", async () => {
    expect((await click()).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(select());
    expect(select().getAttribute("aria-expanded")).toBe("true");
    expect(list()!.textContent).toBe("LowMediumMoreHighHuge");
    await act(async () => { list()!.querySelectorAll<HTMLElement>('[role="option"]')[2]!.click(); });
    expect(changed.mock.calls).toEqual([["high"]]);
    expect(select().value).toBe("high");
    await gone();
    expect(list()).toBeNull();
  });

  it("moves over disabled options with the arrows, and picks with Enter", async () => {
    await press("ArrowDown");
    expect(current()).toBe("Low");
    await press("ArrowDown");
    expect(current()).toBe("High");
    await press("End");
    expect(current()).toBe("Huge");
    expect(changed).not.toHaveBeenCalled();
    await press("Enter");
    expect(changed.mock.calls).toEqual([["huge"]]);
  });

  it("finds an option by its first letters", async () => {
    await press("ArrowDown", "h", "u");
    expect(current()).toBe("Huge");
  });

  it("closes on Escape without a choice, and the panel around it never sees that Escape", async () => {
    await press("ArrowDown", "ArrowDown", "Escape");
    await gone();
    expect(list()).toBeNull();
    expect(changed).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalledWith("Escape");
    await press("Escape");
    expect(outer).toHaveBeenCalledWith("Escape");
  });

  it("leaves a finger the system's picker", async () => {
    coarse = true;
    expect((await click()).defaultPrevented).toBe(false);
    expect(list()).toBeNull();
  });
});
