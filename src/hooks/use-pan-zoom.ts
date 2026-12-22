import { useCallback, useLayoutEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefCallback } from "react";
import { reducedMotion } from "@/lib/reduced-motion";

export interface PanZoomOptions {
  min?: number;
  max?: number;
  /** How much one press of a button or key zooms. */
  step?: number;
  doubleClickScale?: number;
  /** A click on the content zooms in this many times at the pointer (out with Alt), and at the maximum back to the start, in place of the double click. */
  clickZoom?: number;
  /** The pointer belongs to something else, such as drawing on the content: a drag and a click do nothing here. */
  pointerBusy?: boolean;
  /** Runs whenever the content moves, before an animated move has finished. */
  onMove?: () => void;
  enabled?: boolean;
  /** The content scrolls and its text can be selected: a plain wheel, a mouse drag and a double click stay with it, and only a pinch zooms. */
  scrollable?: boolean;
}

export interface PanZoom {
  viewportRef: RefCallback<HTMLElement>;
  contentRef: RefCallback<HTMLElement>;
  scale: number;
  zoomed: boolean;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  onKeyDown: (event: ReactKeyboardEvent) => void;
  /** For keys heard elsewhere: whether this one moved the content. */
  pressKey: (event: PanZoomKey) => boolean;
}

export type PanZoomKey = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "target">;

export interface PanZoomView { scale: number; x: number; y: number }
interface Point { x: number; y: number }
/** An unscaled box, measured from the viewport's corner. */
interface Box extends Point { width: number; height: number }
type Size = Pick<Box, "width" | "height">;

const REST: PanZoomView = { scale: 1, x: 0, y: 0 };
const DRAG_THRESHOLD_PX = 4;
const ARROW_PAN_PX = 40;
const STEP_MOTION = "transform 200ms cubic-bezier(.23, 1, .32, 1)";
const SCALE_SETTLE_MS = 100;
/** A zoom this close to 1 is 1, however many steps led there. */
const REST_SNAP = 0.005;
const LINE_PX = 16;
const PAGE_PX = 100;
const WHEEL_SPEED = 0.0015;
/** Chromium and Firefox report a trackpad pinch as a ctrl wheel with deltas far smaller than a mouse wheel's. */
const PINCH_SPEED = 0.01;
const PINCH_MAX_DELTA = 50;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function clampAxis(offset: number, start: number, length: number, scale: number, room: number): number {
  const scaled = length * scale;
  if (scaled <= room) return clamp(start + (length - scaled) / 2, 0, room - scaled) - start;
  return clamp(offset, room - scaled - start, -start);
}

/** Keeps content larger than the viewport against its edges, and smaller content centred where it rests. */
export function clampView(view: PanZoomView, content: Box, viewport: Size): PanZoomView {
  if (view.scale === 1 && content.width <= viewport.width && content.height <= viewport.height) return REST;
  return {
    scale: view.scale,
    x: clampAxis(view.x, content.x, content.width, view.scale, viewport.width),
    y: clampAxis(view.y, content.y, content.height, view.scale, viewport.height),
  };
}

/** Scales around `point`, which stays over the same spot of the content. */
export function zoomView(view: PanZoomView, scale: number, point: Point, content: Box, viewport: Size): PanZoomView {
  const ratio = scale / view.scale;
  const left = point.x - content.x;
  const top = point.y - content.y;
  return clampView({ scale, x: left - (left - view.x) * ratio, y: top - (top - view.y) * ratio }, content, viewport);
}

const wheelPixels = (delta: number, mode: number) => delta * (mode === 1 ? LINE_PX : mode === 2 ? PAGE_PX : 1);

export function wheelFactor(event: Pick<WheelEvent, "deltaY" | "deltaMode" | "ctrlKey" | "metaKey">): number {
  const delta = wheelPixels(event.deltaY, event.deltaMode);
  const pinch = (event.ctrlKey || event.metaKey) && event.deltaMode === 0 && Math.abs(delta) < PINCH_MAX_DELTA;
  return Math.exp(-delta * (pinch ? PINCH_SPEED : WHEEL_SPEED));
}

/** Offsets ignore transforms, so the box is right in the middle of a zoom animation too. */
function restingBox(content: HTMLElement, viewport: HTMLElement): Box {
  let x = content.offsetLeft;
  let y = content.offsetTop;
  let parent = content.offsetParent;
  while (parent instanceof HTMLElement && parent !== viewport && parent !== viewport.offsetParent) {
    x += parent.offsetLeft + parent.clientLeft - parent.scrollLeft;
    y += parent.offsetTop + parent.clientTop - parent.scrollTop;
    parent = parent.offsetParent;
  }
  if (parent !== viewport) {
    x -= viewport.offsetLeft + viewport.clientLeft;
    y -= viewport.offsetTop + viewport.clientTop;
  }
  return { x, y, width: content.offsetWidth, height: content.offsetHeight };
}

function scrollsFurther(target: EventTarget | null, viewport: HTMLElement, deltaX: number, deltaY: number): boolean {
  for (let element = target instanceof Element ? target : null; element && element !== viewport; element = element.parentElement) {
    const overflow = getComputedStyle(element);
    const horizontal = /auto|scroll/.test(overflow.overflowX) && (deltaX < 0 ? element.scrollLeft > 0 : deltaX > 0 && element.scrollLeft < element.scrollWidth - element.clientWidth - 1);
    const vertical = /auto|scroll/.test(overflow.overflowY) && (deltaY < 0 ? element.scrollTop > 0 : deltaY > 0 && element.scrollTop < element.scrollHeight - element.clientHeight - 1);
    if (horizontal || vertical) return true;
  }
  return false;
}

const typesIn = (target: EventTarget | null) => target instanceof Element && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])") !== null;
const presses = (target: EventTarget | null) => target instanceof Element && target.closest("button, a[href], [role='button'], [role='slider']") !== null;

interface Drag { id: number; from: Point; view: PanZoomView; moved: boolean }
interface Pinch { distance: number; middle: Point; view: PanZoomView }

const DEFAULTS: Required<PanZoomOptions> = { min: 1, max: 5, step: 1.4, doubleClickScale: 2.5, clickZoom: 0, pointerBusy: false, onMove: () => {}, enabled: true, scrollable: false };

class PanZoomController {
  options = DEFAULTS;
  private view = REST;
  private viewport: HTMLElement | null = null;
  private content: HTMLElement | null = null;
  private published = 1;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private readonly touches = new Map<number, Point>();
  private drag: Drag | null = null;
  private pinch: Pinch | null = null;
  private swallowClick = false;

  constructor(private readonly onScale: (scale: number) => void) {}

  readonly attachViewport = (viewport: HTMLElement | null) => {
    if (!viewport) return;
    this.viewport = viewport;
    this.applyMode();
    const listening = new AbortController();
    const { signal } = listening;
    viewport.addEventListener("wheel", this.onWheel, { passive: false, signal });
    viewport.addEventListener("pointerdown", this.onPointerDown, { signal });
    viewport.addEventListener("pointermove", this.onPointerMove, { signal });
    viewport.addEventListener("pointerup", this.onPointerEnd, { signal });
    viewport.addEventListener("pointercancel", this.onPointerEnd, { signal });
    viewport.addEventListener("click", this.onClick, { capture: true, signal });
    viewport.addEventListener("dblclick", this.onDoubleClick, { signal });
    viewport.addEventListener("dragstart", this.onDragStart, { signal });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.move(this.view));
    observer?.observe(viewport);
    return () => {
      listening.abort();
      observer?.disconnect();
      this.endGesture();
      clearTimeout(this.settle);
      this.viewport = null;
    };
  };

  readonly attachContent = (content: HTMLElement | null) => {
    if (!content) return;
    this.content = content;
    content.style.transformOrigin = "0 0";
    this.reset(false);
    let size = { width: content.offsetWidth, height: content.offsetHeight };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      const next = { width: content.offsetWidth, height: content.offsetHeight };
      if (next.width === size.width && next.height === size.height) return;
      size = next;
      this.reset(false);
    });
    observer?.observe(content);
    return () => {
      observer?.disconnect();
      this.content = null;
    };
  };

  configure(options: Required<PanZoomOptions>) {
    const { enabled } = this.options;
    this.options = options;
    if (enabled && !options.enabled) this.reset(false);
    this.applyMode();
  }

  readonly zoomIn = () => this.zoomBy(this.options.step);
  readonly zoomOut = () => this.zoomBy(1 / this.options.step);

  reset(animated: boolean) {
    this.endGesture();
    this.move(REST, animated);
  }

  readonly key = (event: PanZoomKey): boolean => {
    if (!this.options.enabled || event.metaKey || event.ctrlKey || event.altKey || typesIn(event.target)) return false;
    switch (event.key) {
      case "+": case "=": this.zoomIn(); return true;
      case "-": case "_": this.zoomOut(); return true;
      case "0": case "f": case "F": this.reset(true); return true;
      case "ArrowLeft": return this.panBy(event.target, -ARROW_PAN_PX, 0);
      case "ArrowRight": return this.panBy(event.target, ARROW_PAN_PX, 0);
      case "ArrowUp": return this.panBy(event.target, 0, -ARROW_PAN_PX);
      case "ArrowDown": return this.panBy(event.target, 0, ARROW_PAN_PX);
      default: return false;
    }
  };

  private panBy(target: EventTarget | null, deltaX: number, deltaY: number): boolean {
    if (this.view.scale === 1 || !this.viewport) return false;
    if (this.options.scrollable && scrollsFurther(target, this.viewport, deltaX, deltaY)) return false;
    this.move({ ...this.view, x: this.view.x - deltaX, y: this.view.y - deltaY }, true);
    return true;
  }

  private zoomBy(factor: number) {
    if (!this.viewport) return;
    this.zoomTo(this.view.scale * factor, { x: this.viewport.clientWidth / 2, y: this.viewport.clientHeight / 2 }, true);
  }

  private zoomTo(scale: number, point: Point, animated: boolean, from = this.view) {
    const { viewport, content, options } = this;
    if (!viewport || !content || !options.enabled) return;
    const bounded = clamp(scale, options.min, options.max);
    this.show(zoomView(from, Math.abs(bounded - 1) < REST_SNAP ? 1 : bounded, point, restingBox(content, viewport), { width: viewport.clientWidth, height: viewport.clientHeight }), animated);
  }

  private move(view: PanZoomView, animated = false) {
    const { viewport, content } = this;
    if (!viewport || !content) return this.show(view, false);
    this.show(clampView(view, restingBox(content, viewport), { width: viewport.clientWidth, height: viewport.clientHeight }), animated);
  }

  private show(view: PanZoomView, animated: boolean) {
    const { style } = this.content ?? {};
    this.view = view;
    if (style) {
      style.transition = animated && !reducedMotion() ? STEP_MOTION : "none";
      style.transform = view.scale === 1 && view.x === 0 && view.y === 0 ? "" : `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    }
    this.applyMode();
    this.options.onMove();
    this.publish(animated);
  }

  private publish(now: boolean) {
    const { scale } = this.view;
    if (now || scale === 1 || this.published === 1) {
      clearTimeout(this.settle);
      this.settle = undefined;
      if (scale !== this.published) this.onScale(this.published = scale);
      return;
    }
    this.settle ??= setTimeout(() => {
      this.settle = undefined;
      this.publish(true);
    }, SCALE_SETTLE_MS);
  }

  private applyMode() {
    if (!this.viewport) return;
    const { style } = this.viewport;
    const { enabled, scrollable, clickZoom, pointerBusy } = this.options;
    const zoomed = this.view.scale !== 1;
    style.touchAction = !enabled ? "" : scrollable && !zoomed ? "pan-x pan-y" : "none";
    style.userSelect = enabled && !scrollable ? "none" : "";
    style.cursor = !enabled || scrollable || pointerBusy || !zoomed ? "" : this.drag?.moved ? "grabbing" : "grab";
    if (this.content) this.content.style.cursor = clickZoom && !pointerBusy && !zoomed ? "zoom-in" : "";
  }

  private pointIn(event: Pick<MouseEvent, "clientX" | "clientY">): Point {
    const { left, top } = this.viewport!.getBoundingClientRect();
    return { x: event.clientX - left - this.viewport!.clientLeft, y: event.clientY - top - this.viewport!.clientTop };
  }

  private endGesture() {
    this.drag = null;
    this.pinch = null;
    this.touches.clear();
  }

  private readonly onWheel = (event: WheelEvent) => {
    const { enabled, scrollable } = this.options;
    if (!enabled) return;
    if (!scrollable || event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.zoomTo(this.view.scale * wheelFactor(event), this.pointIn(event), false);
      return;
    }
    const deltaX = wheelPixels(event.deltaX, event.deltaMode);
    const deltaY = wheelPixels(event.deltaY, event.deltaMode);
    if (this.view.scale === 1 || scrollsFurther(event.target, this.viewport!, deltaX, deltaY)) return;
    event.preventDefault();
    this.move({ ...this.view, x: this.view.x - deltaX, y: this.view.y - deltaY });
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    this.swallowClick = false;
    if (!this.options.enabled || event.button !== 0 || typesIn(event.target)) return;
    const point = this.pointIn(event);
    if (event.pointerType === "touch") {
      this.touches.set(event.pointerId, point);
      if (this.touches.size === 2) return this.startPinch();
    }
    if (this.touches.size > 2 || (this.options.scrollable && event.pointerType !== "touch")) return;
    if (this.view.scale !== 1 && !this.options.pointerBusy) this.drag = { id: event.pointerId, from: point, view: this.view, moved: false };
  };

  private startPinch() {
    const [first, second] = [...this.touches.values()];
    if (!first || !second) return;
    this.drag = null;
    this.pinch = { distance: Math.hypot(first.x - second.x, first.y - second.y) || 1, middle: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }, view: this.view };
  }

  private readonly onPointerMove = (event: PointerEvent) => {
    const point = this.pointIn(event);
    if (this.touches.has(event.pointerId)) this.touches.set(event.pointerId, point);
    if (this.pinch) return this.followPinch(event);
    const { drag } = this;
    if (drag?.id !== event.pointerId) return;
    const x = point.x - drag.from.x;
    const y = point.y - drag.from.y;
    if (!drag.moved) {
      if (Math.hypot(x, y) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      this.viewport?.setPointerCapture(event.pointerId);
    }
    this.move({ scale: drag.view.scale, x: drag.view.x + x, y: drag.view.y + y });
  };

  private followPinch(event: PointerEvent) {
    const [first, second] = [...this.touches.values()];
    const { pinch } = this;
    if (!pinch || !first || !second || !this.touches.has(event.pointerId)) return;
    const middle = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    const moved = { ...pinch.view, x: pinch.view.x + middle.x - pinch.middle.x, y: pinch.view.y + middle.y - pinch.middle.y };
    this.zoomTo(pinch.view.scale * Math.hypot(first.x - second.x, first.y - second.y) / pinch.distance, middle, false, moved);
  }

  private readonly onPointerEnd = (event: PointerEvent) => {
    this.touches.delete(event.pointerId);
    if (this.pinch) {
      if (this.touches.size < 2) this.pinch = null;
      this.swallowNextClick();
      const [rest] = this.touches;
      if (rest && this.view.scale !== 1) this.drag = { id: rest[0], from: rest[1], view: this.view, moved: true };
    } else if (this.drag?.id === event.pointerId) {
      if (this.drag.moved && event.type === "pointerup") this.swallowNextClick();
      this.drag = null;
    }
    this.applyMode();
  };

  /** A browser fires the click that ends a drag in the pointerup's own task. */
  private swallowNextClick() {
    this.swallowClick = true;
    setTimeout(() => { this.swallowClick = false; }, 0);
  }

  private readonly onClick = (event: MouseEvent) => {
    if (this.swallowClick) {
      this.swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const { clickZoom, max, pointerBusy } = this.options;
    if (!clickZoom || pointerBusy || presses(event.target) || !this.content?.contains(event.target as Node)) return;
    if (!event.altKey && this.view.scale >= max) this.reset(true);
    else this.zoomTo(this.view.scale * (event.altKey ? 1 / clickZoom : clickZoom), this.pointIn(event), true);
  };

  private readonly onDoubleClick = (event: MouseEvent) => {
    const { enabled, scrollable, doubleClickScale, clickZoom, pointerBusy } = this.options;
    if (!enabled || scrollable || clickZoom || pointerBusy || presses(event.target)) return;
    if (this.view.scale !== 1) this.reset(true);
    else this.zoomTo(doubleClickScale, this.pointIn(event), true);
  };

  private readonly onDragStart = (event: DragEvent) => {
    if (this.options.enabled && !this.options.scrollable) event.preventDefault();
  };
}

/** Zooms and pans one element inside a viewport by wheel, pinch, drag, double click and keys, writing the transform straight to the element. */
export function usePanZoom(options: PanZoomOptions = {}): PanZoom {
  const [scale, setScale] = useState(1);
  const [controller] = useState(() => new PanZoomController(setScale));
  const {
    min = DEFAULTS.min, max = DEFAULTS.max, step = DEFAULTS.step, doubleClickScale = DEFAULTS.doubleClickScale, clickZoom = DEFAULTS.clickZoom,
    pointerBusy = DEFAULTS.pointerBusy, onMove = DEFAULTS.onMove, enabled = DEFAULTS.enabled, scrollable = DEFAULTS.scrollable,
  } = options;
  useLayoutEffect(() => {
    controller.configure({ min, max, step, doubleClickScale, clickZoom, pointerBusy, onMove, enabled, scrollable });
  }, [controller, min, max, step, doubleClickScale, clickZoom, pointerBusy, onMove, enabled, scrollable]);
  const reset = useCallback(() => controller.reset(true), [controller]);
  const onKeyDown = useCallback((event: ReactKeyboardEvent) => {
    if (!event.defaultPrevented && controller.key(event)) event.preventDefault();
  }, [controller]);
  return { viewportRef: controller.attachViewport, contentRef: controller.attachContent, scale, zoomed: scale !== 1, zoomIn: controller.zoomIn, zoomOut: controller.zoomOut, reset, onKeyDown, pressKey: controller.key };
}
