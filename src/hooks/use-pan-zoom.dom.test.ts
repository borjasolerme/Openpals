// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampView, usePanZoom, wheelFactor, zoomView, type PanZoom, type PanZoomOptions } from "./use-pan-zoom";

const VIEWPORT = { width: 800, height: 600 };
/** Centred in the viewport, the way a viewer lays a picture out. */
const CONTENT = { x: 200, y: 150, width: 400, height: 300 };

let root: Root | null = null;
let container: HTMLElement;
let zoom: PanZoom;
let clicks = 0;
let resized: Array<() => void> = [];

function Stage(options: PanZoomOptions) {
  zoom = usePanZoom(options);
  return createElement("div", { ref: zoom.viewportRef, "data-viewport": "", onKeyDown: zoom.onKeyDown, onClick: () => { clicks += 1; } },
    createElement("div", { ref: zoom.contentRef, "data-content": "" }));
}
const viewport = () => container.querySelector<HTMLElement>("[data-viewport]")!;
const content = () => container.querySelector<HTMLElement>("[data-content]")!;
const mount = (options: PanZoomOptions = {}) => act(async () => root!.render(createElement(Stage, options)));
const view = () => {
  const [, x, y, scale] = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(content().style.transform) ?? [null, 0, 0, 1];
  return { x: Number(x), y: Number(y), scale: Number(scale) };
};
/** Where a point of the content (as a fraction of its size) is drawn in the viewport. */
const drawnAt = (fx: number, fy: number) => {
  const { x, y, scale } = view();
  return { x: CONTENT.x + x + fx * CONTENT.width * scale, y: CONTENT.y + y + fy * CONTENT.height * scale };
};
const fire = (type: string, init: Record<string, unknown> = {}) => act(async () => {
  const Kind = type === "wheel" ? WheelEvent : type.startsWith("pointer") ? PointerEvent : type.startsWith("key") ? KeyboardEvent : MouseEvent;
  const event = new Kind(type, { bubbles: true, cancelable: true, button: 0, ...init });
  // happy-dom's WheelEvent has no pointer position or modifier keys.
  if (type === "wheel") for (const [key, value] of Object.entries({ clientX: 0, clientY: 0, ctrlKey: false, metaKey: false, ...init })) Object.defineProperty(event, key, { value });
  content().dispatchEvent(event);
});
const pointer = (type: string, clientX: number, clientY: number, pointerId = 1, pointerType = "mouse") => fire(type, { clientX, clientY, pointerId, pointerType });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  clicks = 0;
  resized = [];
  vi.stubGlobal("ResizeObserver", class { constructor(run: () => void) { resized.push(run); } observe() {} disconnect() {} });
  const inViewport = (element: HTMLElement) => element.hasAttribute("data-viewport");
  for (const [name, read] of Object.entries({
    offsetLeft: (element: HTMLElement) => inViewport(element) ? 0 : CONTENT.x,
    offsetTop: (element: HTMLElement) => inViewport(element) ? 0 : CONTENT.y,
    offsetWidth: (element: HTMLElement) => inViewport(element) ? VIEWPORT.width : Number(element.dataset.width ?? CONTENT.width),
    offsetHeight: (element: HTMLElement) => inViewport(element) ? VIEWPORT.height : CONTENT.height,
    clientWidth: () => VIEWPORT.width,
    clientHeight: () => VIEWPORT.height,
  })) vi.spyOn(HTMLElement.prototype, name as "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return read(this) as number; });
  HTMLElement.prototype.setPointerCapture = () => {};
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the zoom arithmetic", () => {
  it("keeps the point under the pointer where it is", () => {
    const zoomed = zoomView({ scale: 1, x: 0, y: 0 }, 3, { x: 300, y: 225 }, CONTENT, VIEWPORT);
    expect(CONTENT.x + zoomed.x + 0.25 * CONTENT.width * 3).toBe(300);
    expect(CONTENT.y + zoomed.y + 0.25 * CONTENT.height * 3).toBe(225);
  });

  it("holds large content against the viewport's edges and centres small content", () => {
    expect(clampView({ scale: 3, x: 9999, y: -9999 }, CONTENT, VIEWPORT)).toEqual({ scale: 3, x: -200, y: 600 - 900 - 150 });
    expect(clampView({ scale: 1.5, x: 500, y: 500 }, CONTENT, VIEWPORT)).toEqual({ scale: 1.5, x: -100, y: -75 });
    expect(clampView({ scale: 1, x: 30, y: 30 }, CONTENT, VIEWPORT)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("reads lines, pages and a trackpad pinch", () => {
    const wheel = (deltaY: number, deltaMode = 0, ctrlKey = false) => wheelFactor({ deltaY, deltaMode, ctrlKey, metaKey: false });
    expect(wheel(-100)).toBeCloseTo(Math.exp(0.15));
    expect(wheel(-3, 1)).toBeCloseTo(wheel(-48));
    expect(wheel(-10, 0, true)).toBeCloseTo(Math.exp(0.1));
    expect(wheel(-100, 0, true)).toBeCloseTo(Math.exp(0.15));
  });
});

describe("usePanZoom", () => {
  it("zooms by the wheel at the pointer without animating, and settles the scale once", async () => {
    vi.useFakeTimers();
    await mount();
    await fire("wheel", { deltaY: -600, clientX: 380, clientY: 288 });
    await fire("wheel", { deltaY: -200, clientX: 380, clientY: 288 });
    expect(view().scale).toBeCloseTo(Math.exp(1.2));
    expect(drawnAt(0.45, 0.46).x).toBeCloseTo(380);
    expect(content().style.transition).toBe("none");
    expect(zoom.zoomed).toBe(true);
    await act(async () => vi.advanceTimersByTime(150));
    expect(zoom.scale).toBeCloseTo(Math.exp(1.2));
  });

  it("steps by buttons and keys with an animation, within its bounds", async () => {
    await mount({ max: 2 });
    await act(async () => zoom.zoomIn());
    expect(zoom.scale).toBe(1.4);
    expect(content().style.transition).toContain("200ms");
    await fire("keydown", { key: "+" });
    expect(zoom.scale).toBeCloseTo(1.96);
    await fire("keydown", { key: "=" });
    expect(zoom.scale).toBe(2);
    await fire("keydown", { key: "0" });
    expect(zoom.scale).toBe(1);
    await fire("keydown", { key: "-" });
    expect(zoom.scale).toBe(1);
    await fire("keydown", { key: "+", metaKey: true });
    expect(zoom.scale).toBe(1);
  });

  it("does not animate with reduced motion", async () => {
    document.documentElement.dataset.reducedMotion = "true";
    await mount();
    await act(async () => zoom.zoomIn());
    delete document.documentElement.dataset.reducedMotion;
    expect(content().style.transition).toBe("none");
  });

  it("toggles on a double click at the point", async () => {
    await mount();
    await fire("dblclick", { clientX: 380, clientY: 288 });
    expect(zoom.scale).toBe(2.5);
    expect(drawnAt(0.45, 0.46)).toEqual({ x: 380, y: 288 });
    await fire("dblclick", { clientX: 380, clientY: 288 });
    expect(view()).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("pans when dragged past 4px and swallows only the click that ends the drag", async () => {
    await mount();
    await fire("dblclick", { clientX: 400, clientY: 300 });
    const before = view();
    await pointer("pointerdown", 400, 300);
    await pointer("pointermove", 402, 301);
    await pointer("pointerup", 402, 301);
    await fire("click");
    expect(view()).toEqual(before);
    expect(clicks).toBe(1);

    await pointer("pointerdown", 400, 300);
    await pointer("pointermove", 420, 310);
    expect(view()).toEqual({ ...before, x: before.x + 20, y: before.y + 10 });
    act(() => {
      content().dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: 420, clientY: 310 }));
      viewport().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(clicks).toBe(1);
    await fire("click");
    expect(clicks).toBe(2);
  });

  it("does not pan at rest, and pans by arrows once zoomed", async () => {
    await mount();
    await pointer("pointerdown", 400, 300);
    await pointer("pointermove", 460, 300);
    await pointer("pointerup", 460, 300);
    await fire("keydown", { key: "ArrowRight" });
    expect(view()).toEqual({ scale: 1, x: 0, y: 0 });
    await fire("dblclick", { clientX: 400, clientY: 300 });
    const { x } = view();
    await fire("keydown", { key: "ArrowRight" });
    expect(view().x).toBe(x - 40);
  });

  it("pinches at the fingers' midpoint", async () => {
    await mount();
    await pointer("pointerdown", 340, 288, 1, "touch");
    await pointer("pointerdown", 420, 288, 2, "touch");
    await pointer("pointermove", 260, 288, 1, "touch");
    await pointer("pointermove", 500, 288, 2, "touch");
    expect(view().scale).toBeCloseTo(3);
    expect(drawnAt(0.45, 0.46).x).toBeCloseTo(380);
  });

  it("goes back to rest when the content's size changes or it is switched off", async () => {
    await mount();
    await act(async () => zoom.zoomIn());
    await act(async () => resized.forEach((run) => run()));
    expect(zoom.scale).toBe(1.4);
    content().dataset.width = "300";
    await act(async () => resized.forEach((run) => run()));
    expect(zoom.scale).toBe(1);
    await act(async () => zoom.zoomIn());
    await mount({ enabled: false });
    expect(zoom.scale).toBe(1);
    await act(async () => zoom.zoomIn());
    expect(zoom.scale).toBe(1);
  });

  it("leaves the wheel, drags and double clicks to scrollable content", async () => {
    await mount({ scrollable: true });
    await fire("wheel", { deltaY: -100 });
    await fire("dblclick");
    expect(zoom.scale).toBe(1);
    await fire("wheel", { deltaY: -100, ctrlKey: true });
    expect(view().scale).toBeGreaterThan(1);
  });
});
