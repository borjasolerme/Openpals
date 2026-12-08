// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MarkablePicture } from "./ImageMarkup";
import { setLocale } from "@/lib/i18n";
import { initialState } from "@/state/store";
import { StoreContext, type StoreValue } from "@/state/store-context";
import type { Bot } from "@/state/store-types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SIDE = 400;
const bot = { id: "b1", name: "Mochi", color: "green" } as Bot;
let host: HTMLDivElement, actions: HTMLDivElement, root: Root;

function render() {
  const store = { state: { ...initialState, bots: [bot] }, dispatch: () => {} } as unknown as StoreValue;
  const picture = createElement(MarkablePicture, {
    source: "blob:picture", picture: new Blob(), name: "cat.png", zoom: "fit", actions, onUnreadable: () => {},
    target: { conversation: { ownerType: "bot", ownerId: bot.id, draftId: "bot:b1:t1" }, done: () => {} },
  });
  act(() => root.render(createElement(StoreContext.Provider, { value: store }, picture)));
}

const find = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T & HTMLElement>(selector);
const byLabel = (label: string) => find(`[aria-label="${label}"]`);
const click = (element: Element | null) => act(() => { (element as HTMLElement).click(); });

function pressAt(x: number, y: number) {
  const layer = find("[data-markup-layer]")!;
  for (const type of ["pointerdown", "pointerup"]) {
    act(() => { layer.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y })); });
  }
}

function type(text: string) {
  const field = find<HTMLTextAreaElement>("[data-markup-note] textarea")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function enter() {
  const field = find("[data-markup-note] textarea")!;
  act(() => { field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
}

function comment(x: number, y: number, text: string) {
  pressAt(x, y);
  type(text);
  enter();
}

beforeEach(() => {
  setLocale("en");
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  for (const side of ["offsetWidth", "offsetHeight"] as const) {
    vi.spyOn(HTMLElement.prototype, side, "get").mockImplementation(function (this: HTMLElement) { return this.tagName === "IMG" ? SIDE : 0; });
  }
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 0, SIDE, SIDE));
  vi.spyOn(HTMLElement.prototype, "setPointerCapture").mockImplementation(() => {});
  host = document.createElement("div");
  actions = document.createElement("div");
  document.body.append(host, actions);
  root = createRoot(host);
  render();
  click([...actions.querySelectorAll("button")].find((button) => button.textContent === "Mark up")!);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  actions.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the comment box on a marked-up picture", () => {
  it("opens on a new spot as a composer addressed to the conversation's bot", () => {
    pressAt(200, 200);
    expect(byLabel("Add a comment")?.getAttribute("role")).toBe("dialog");
    expect(byLabel("Sends to Mochi")).not.toBeNull();
    expect(find("[data-markup-note] textarea")?.getAttribute("placeholder")).toBe("Add a comment");
    expect(byLabel("Remove comment")).toBeNull();
    expect(byLabel("Save comment")?.hasAttribute("disabled")).toBe(true);
    expect(find("[data-markup-note] kbd")).toBeNull();
  });

  it("offers Enter and saving once there is text, and Enter leaves a numbered pin", () => {
    pressAt(200, 200);
    type("Make the sky pink");
    expect(find("[data-markup-note] kbd")?.textContent).toBe("↵");
    expect(byLabel("Save comment")?.hasAttribute("disabled")).toBe(false);
    enter();
    expect(find("[data-markup-note]")).toBeNull();
    const pin = find("[data-markup-badge='1']")!;
    expect(pin.getAttribute("aria-label")).toBe("Comment 1: Make the sky pink");
    expect(pin.querySelector("svg path")).not.toBeNull();
  });

  it("reopens a saved comment for editing, with a way to remove it", () => {
    comment(200, 200, "Make the sky pink");
    click(find("[data-markup-badge='1']"));
    expect(byLabel("Edit comment")).not.toBeNull();
    click(byLabel("Remove comment"));
    expect(find("[data-markup-badge]")).toBeNull();
  });

  it("stacks pins that overlap and fans them out on a click", () => {
    comment(200, 200, "One");
    comment(204, 202, "Two");
    comment(40, 40, "Three");
    const stack = byLabel("2 comments here")!;
    expect(stack.getAttribute("data-markup-stack")).toBe("2");
    expect(find("[data-markup-badge='3']")).not.toBeNull();
    click(stack);
    const fan = find("[data-markup-fan]")!;
    expect([...fan.querySelectorAll("[data-markup-badge]")].map((pin) => pin.getAttribute("data-markup-badge"))).toEqual(["1", "2"]);
    click(fan.querySelector("[data-markup-badge='2']"));
    expect(byLabel("Edit comment")).not.toBeNull();
    expect(find("[data-markup-fan]")).toBeNull();
  });
});
