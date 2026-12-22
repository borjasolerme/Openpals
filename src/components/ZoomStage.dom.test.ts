// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZoomStage, type ZoomStageProps } from "./ZoomStage";

let root: Root;
let opener: HTMLButtonElement;
const onClose = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  opener = document.createElement("button");
  const host = document.createElement("div");
  document.body.append(opener, host);
  opener.focus();
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  onClose.mockReset();
  vi.unstubAllGlobals();
});

const open = (props: Partial<ZoomStageProps> = {}) => act(() => root.render(createElement(ZoomStage, { label: "Chart", onClose, children: createElement("p", null, "content"), ...props })));
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const button = (label: string) => dialog().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const card = () => dialog().querySelector<HTMLElement>(".chat-card")!;
const press = (key: string) => act(() => { dialog().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });

describe("the full-window stage", () => {
  it("is a named modal that takes focus and gives it back", () => {
    open();
    expect(dialog().getAttribute("aria-modal")).toBe("true");
    expect(dialog().getAttribute("aria-label")).toBe("Chart");
    expect(document.activeElement).toBe(dialog());
    act(() => root.render(null));
    expect(document.activeElement).toBe(opener);
  });

  it("zooms with the pill and the keys, up to its limit", () => {
    open({ max: 2 });
    expect(button("Zoom out").getAttribute("aria-disabled")).toBe("true");
    act(() => button("Zoom in").click());
    expect(card().style.transform).toContain("scale(1.4)");
    press("+");
    press("+");
    expect(card().style.transform).toContain("scale(2)");
    expect(button("Zoom in").getAttribute("aria-disabled")).toBe("true");
    act(() => button("Fit to window").click());
    expect(card().style.transform).toBe("");
  });

  it("closes with Escape, without the window hearing it, and with its button", () => {
    const heard = vi.fn();
    window.addEventListener("keydown", heard);
    open();
    press("Escape");
    window.removeEventListener("keydown", heard);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
    act(() => button("Close").click());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes on a press beside the card, not on one that began inside it", () => {
    open();
    const beside = card().parentElement!;
    const click = (from: HTMLElement) => act(() => {
      from.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 1 }));
      beside.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    click(card());
    expect(onClose).not.toHaveBeenCalled();
    click(beside);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("offers a download only where there is one", () => {
    open();
    expect(button("Download PNG")).toBeNull();
    const save = vi.fn();
    open({ download: { label: "Download PNG", save } });
    act(() => button("Download PNG").click());
    expect(save).toHaveBeenCalledOnce();
  });
});
