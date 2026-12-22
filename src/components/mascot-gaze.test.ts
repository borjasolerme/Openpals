// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGazeTracker, easeLook, lookAtTyping, lookTowards, type Look } from "./mascot-gaze";

const box = { left: 100, top: 100, width: 40, height: 40 };

describe("where a bot looks", () => {
  it("turns to the pointer, more the farther it is, and never past its strongest look", () => {
    expect(lookTowards(box, { x: 121, y: 121 })).toEqual({ x: 0, y: 0 });
    const near = lookTowards(box, { x: 180, y: 120 }), far = lookTowards(box, { x: 900, y: 120 });
    expect(near.y).toBe(0);
    expect(near.x).toBeGreaterThan(0);
    expect(far.x).toBe(0.75);
    expect(near.x).toBeLessThan(far.x);
    const corner = lookTowards(box, { x: -900, y: 1140 });
    expect(corner.x).toBeLessThan(0);
    expect(corner.y).toBeGreaterThan(0);
    expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(0.75);
  });

  it("reads along with what is typed, a little down and clearly to its side", () => {
    expect(lookAtTyping(box, { left: 130, top: 300, width: 20, height: 20 })).toEqual({ x: 0.5, y: 0.2 });
    expect(lookAtTyping(box, { left: 700, top: 300, width: 400, height: 40 }).x).toBeGreaterThan(0.5);
  });

  it("glides there at the same speed whatever the frame rate, and arrives", () => {
    const to = { x: 0.7, y: -0.2 };
    let sixty: Look = { x: 0, y: 0 };
    for (let i = 0; i < 6; i++) sixty = easeLook(sixty, to, 1000 / 60);
    const twenty = [1, 2].reduce((at) => easeLook(at, to, 50), { x: 0, y: 0 });
    expect(twenty.x).toBeCloseTo(sixty.x, 6);
    let at = sixty;
    for (let i = 0; i < 60; i++) at = easeLook(at, to, 1000 / 60);
    expect(at).toEqual(to);
  });
});

describe("the tracker", () => {
  let looks: Look[];
  let greeted: number;
  let remove: () => void;
  const element = document.createElement("div");
  const move = (x: number, y: number, pointerType = "mouse") => window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, pointerType }));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 40, 40));
    looks = [];
    greeted = 0;
    remove = createGazeTracker(window).add({ element, look: (at) => looks.push(at), greet: () => { greeted += 1; } });
  });
  afterEach(() => {
    remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("follows the pointer anywhere in the window, looks ahead once it rests, and then asks for no frames", () => {
    move(700, 120);
    vi.advanceTimersByTime(1000);
    expect(looks.at(-1)!.x).toBeCloseTo(0.75);
    const settled = looks.length;
    vi.advanceTimersByTime(1000);
    expect(looks).toHaveLength(settled);
    vi.advanceTimersByTime(2000);
    expect(looks.at(-1)).toEqual({ x: 0, y: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("looks at the field being typed in, then back at nothing", () => {
    const field = document.createElement("textarea");
    document.body.append(field);
    vi.spyOn(field, "getBoundingClientRect").mockReturnValue(new DOMRect(600, 700, 300, 40));
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
    vi.advanceTimersByTime(900);
    expect(looks.at(-1)!.x).toBeGreaterThan(0.5);
    vi.advanceTimersByTime(2000);
    expect(looks.at(-1)).toEqual({ x: 0, y: 0 });
    field.remove();
  });

  it("greets the pointer once each time it comes over", () => {
    move(110, 110);
    vi.advanceTimersByTime(100);
    move(115, 118);
    vi.advanceTimersByTime(100);
    expect(greeted).toBe(1);
    move(400, 400);
    vi.advanceTimersByTime(2000);
    move(110, 110);
    vi.advanceTimersByTime(100);
    expect(greeted).toBe(2);
  });

  it("ignores touches, and stops listening when no bot is left", () => {
    move(700, 120, "touch");
    vi.advanceTimersByTime(500);
    expect(looks).toEqual([]);
    remove();
    move(700, 120);
    expect(vi.getTimerCount()).toBe(0);
  });
});
