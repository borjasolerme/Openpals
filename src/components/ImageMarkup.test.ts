// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MarkablePicture } from "./ImageMarkup";
import { StageContext, type StageControls } from "./file-stage/stage-context";
import { setLocale } from "@/lib/i18n";
import type { Bot } from "@/state/store-types";
import { withStore } from "@/testing/with-store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SIDE = 400;
const bot = { id: "b1", name: "Mochi", color: "green" } as Bot;
const close = vi.fn();
let stageKey: ((event: KeyboardEvent) => boolean) | null = null;
let host: HTMLDivElement, actions: HTMLDivElement, root: Root;

function render() {
  const picture = createElement(MarkablePicture, {
    source: "blob:picture", picture: new Blob(), name: "cat.png", onUnreadable: () => {},
    target: { conversation: { ownerType: "bot", ownerId: bot.id, draftId: "bot:b1:t1" }, done: () => {} },
  });
  const stage: StageControls = {
    zoom: 1, query: "", match: 0, commenting: false, setCommenting: () => {}, save: {} as StageControls["save"], actions: null, markupSlot: actions, bottomRoom: 0,
    showZoom: () => {}, showMatches: () => {}, showPages: () => {}, offerComment: () => {}, onKeys: (listener) => { stageKey = listener; }, joinFrame: () => () => {}, close, takeFocus: () => {}, holdPicture: () => {}, jump: null, land: () => {},
  };
  act(() => root.render(withStore({ bots: [bot] }, createElement(StageContext.Provider, { value: stage }, picture))));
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

function dragPin(number: number, from: { x: number; y: number }, to: { x: number; y: number }) {
  const pin = find(`[data-markup-badge='${number}']`)!;
  act(() => { pin.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 2, clientX: from.x, clientY: from.y })); });
  act(() => { pin.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 2, clientX: to.x, clientY: to.y })); });
  act(() => { pin.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 2, clientX: to.x, clientY: to.y })); });
  click(pin);
}

const keyOn = (element: Element | null, key: string, init: KeyboardEventInit = {}) =>
  act(() => { element!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init })); });
const pinAt = (number: number) => {
  const pin = find(`[data-markup-badge='${number}']`)!;
  return { left: Number.parseFloat(pin.style.left), top: Number.parseFloat(pin.style.top) };
};

function type(text: string) {
  const field = find<HTMLTextAreaElement>("[data-comment-box] textarea")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function enter() {
  const field = find("[data-comment-box] textarea")!;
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
  click(actions.querySelector("button[aria-label='Mark up']"));
});

const chooseComment = () => click(find("[data-markup-tool='comment']"));

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  actions.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the pencil", () => {
  const lines = () => host.querySelectorAll("[data-markup-layer] path[stroke-linecap]").length;
  const drag = (from: number, to: number) => {
    const layer = find("[data-markup-layer]")!;
    for (const [type, at] of [["pointerdown", from], ["pointermove", to], ["pointerup", to]] as const) {
      act(() => { layer.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: at, clientY: at })); });
    }
  };

  it("draws as soon as it is picked up, and a click without a drag leaves nothing", () => {
    pressAt(200, 200);
    expect(find("[data-comment-box]")).toBeNull();
    drag(100, 200);
    expect(lines()).toBe(1);
    expect(find("[data-comment-box]")).toBeNull();
    expect(find("[data-markup-badge]")).toBeNull();
  });

  it("draws again when it is picked up after commenting", () => {
    chooseComment();
    click(actions.querySelector("button"));
    click(actions.querySelector("button"));
    drag(100, 200);
    expect(lines()).toBe(1);
  });
});

describe("the comment box on a marked-up picture", () => {
  beforeEach(chooseComment);

  it("opens on a new spot as a composer addressed to the conversation's bot", () => {
    pressAt(200, 200);
    expect(byLabel("Add a comment")?.getAttribute("role")).toBe("dialog");
    expect(byLabel("Sends to Mochi")).not.toBeNull();
    expect(find("[data-comment-box] textarea")?.getAttribute("placeholder")).toBe("Add a comment");
    expect(byLabel("Remove comment")).toBeNull();
    expect(byLabel("Save comment")?.hasAttribute("disabled")).toBe(true);
  });

  it("offers saving once there is text, and Enter leaves a numbered pin", () => {
    pressAt(200, 200);
    type("Make the sky pink");
    expect(byLabel("Save comment")?.hasAttribute("disabled")).toBe(false);
    enter();
    expect(find("[data-comment-box]")).toBeNull();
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

  it("removes an empty comment with Backspace in its box, and a saved one with Delete on its pin", () => {
    pressAt(200, 200);
    keyOn(find("[data-comment-box] textarea"), "Backspace");
    expect(find("[data-comment-box]")).toBeNull();
    expect(find("[data-markup-badge]")).toBeNull();

    comment(200, 200, "Make the sky pink");
    pressAt(60, 300);
    type("x");
    keyOn(find("[data-comment-box] textarea"), "Backspace");
    expect(find("[data-markup-badge='2']")).not.toBeNull();
    keyOn(find("[data-markup-badge='1']"), "Delete");
    expect([...host.querySelectorAll("[data-markup-badge]")].map((pin) => pin.getAttribute("aria-label"))).toEqual(["Comment 1: x"]);
  });

  it("moves a pin by dragging it, without opening its comment, and with the arrow keys", () => {
    comment(200, 200, "Make the sky pink");
    const before = pinAt(1);
    dragPin(1, { x: 205, y: 190 }, { x: 255, y: 150 });
    expect(pinAt(1)).toEqual({ left: before.left + 50, top: before.top - 40 });
    expect(find("[data-comment-box]")).toBeNull();
    keyOn(find("[data-markup-badge='1']"), "ArrowRight", { shiftKey: true });
    expect(pinAt(1).left).toBeCloseTo(before.left + 60);
    click(find("[data-markup-badge='1']"));
    expect(byLabel("Edit comment")).not.toBeNull();
  });
});

describe("leaving mark-up", () => {
  beforeEach(chooseComment);

  const escape = () => { let used = false; act(() => { used = stageKey!(new KeyboardEvent("keydown", { key: "Escape" })); }); return used; };

  it("puts the pencil down on Escape, keeps the marks, and leaves the next Escape to the file", () => {
    comment(200, 200, "Make the sky pink");
    expect(escape()).toBe(true);
    expect(find("[data-markup-layer]")?.dataset.markupLayer).toBe("idle");
    expect(find("[data-markup-badge='1']")).not.toBeNull();
    expect(escape()).toBe(false);
  });

  it("closes the file on a click beside the picture only while nothing is being marked", () => {
    const around = byLabel("Preview of cat.png");
    click(around);
    expect(close).not.toHaveBeenCalled();
    escape();
    click(around);
    expect(close).toHaveBeenCalledOnce();
  });
});
