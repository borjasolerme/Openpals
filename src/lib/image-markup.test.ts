import { describe, expect, it } from "vitest";

import {
  addMark, moveMark, pinPlace, pinStacks, extendTrail, markedUpName, markedUpSize, markForGesture, markupRequest, MARKS_MAX, MARK_NOTE_MAX, setMarkNote,
  type Gesture, type Mark,
} from "./image-markup";

const shown = { width: 400, height: 300 };
const gesture = (overrides: Partial<Gesture>): Gesture => ({
  start: { x: 0.2, y: 0.2 }, end: { x: 0.2, y: 0.2 }, trail: [{ x: 0.2, y: 0.2 }], dragged: false, drawing: false, ...overrides,
});

describe("markForGesture", () => {
  it("makes a spot from a press without a drag, even with the pencil", () => {
    expect(markForGesture(gesture({}), shown)).toEqual({ kind: "spot", at: { x: 0.2, y: 0.2 }, note: "" });
    expect(markForGesture(gesture({ drawing: true }), shown)?.kind).toBe("spot");
  });

  it("makes a box from a drag, whichever way it went", () => {
    expect(markForGesture(gesture({ start: { x: 0.6, y: 0.5 }, end: { x: 0.1, y: 0.2 }, dragged: true }), shown))
      .toEqual({ kind: "box", box: { x: 0.1, y: 0.2, width: 0.5, height: 0.3 }, note: "" });
  });

  it("keeps a box inside the picture when the drag leaves it", () => {
    const made = markForGesture(gesture({ start: { x: 0.5, y: 0.5 }, end: { x: 1.4, y: -0.3 }, dragged: true }), shown);
    expect(made).toEqual({ kind: "box", box: { x: 0.5, y: 0, width: 0.5, height: 0.5 }, note: "" });
  });

  it("drops a box too thin to see", () => {
    expect(markForGesture(gesture({ start: { x: 0.1, y: 0.1 }, end: { x: 0.5, y: 0.11 }, dragged: true }), shown)).toBeNull();
  });

  it("makes a line from a pencil drag", () => {
    const trail = [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.2 }];
    expect(markForGesture(gesture({ trail, dragged: true, drawing: true }), shown)).toEqual({ kind: "line", points: trail });
  });
});

describe("extendTrail", () => {
  it("skips points the pointer barely moved to", () => {
    const trail = [{ x: 0.5, y: 0.5 }];
    expect(extendTrail(trail, { x: 0.501, y: 0.5 }, shown)).toBe(trail);
    expect(extendTrail(trail, { x: 0.52, y: 0.5 }, shown)).toHaveLength(2);
  });
});

describe("marks", () => {
  it("gives each new mark a colour no other mark has", () => {
    let marks: Mark[] = [];
    marks = addMark(marks, { kind: "spot", at: { x: 0, y: 0 }, note: "" }, "a");
    marks = addMark(marks, { kind: "spot", at: { x: 0, y: 0 }, note: "" }, "b");
    marks = marks.filter((mark) => mark.id !== "a");
    marks = addMark(marks, { kind: "spot", at: { x: 0, y: 0 }, note: "" }, "c");
    expect(marks.map((mark) => mark.color)).toEqual([1, 0]);
  });

  it("keeps the latest marks when there are too many", () => {
    let marks: Mark[] = [];
    for (let index = 0; index < MARKS_MAX + 3; index += 1) marks = addMark(marks, { kind: "line", points: [] }, `m${index}`);
    expect(marks).toHaveLength(MARKS_MAX);
    expect(marks[0]!.id).toBe("m3");
  });

  it("cuts a long note and leaves lines alone", () => {
    const marks = addMark(addMark([], { kind: "box", box: { x: 0, y: 0, width: 1, height: 1 }, note: "" }, "a"), { kind: "line", points: [] }, "b");
    const noted = setMarkNote(setMarkNote(marks, "a", "x".repeat(400)), "b", "ignored");
    expect(noted[0]).toMatchObject({ note: "x".repeat(MARK_NOTE_MAX) });
    expect(noted[1]).not.toHaveProperty("note");
  });
});

describe("pinPlace", () => {
  const pin = { width: 0.1, height: 0.1 };
  it("points its tail at a spot", () => {
    expect(pinPlace({ kind: "spot", id: "a", color: 0, at: { x: 0.4, y: 0.5 }, note: "" }, pin)).toEqual({ x: 0.4, y: 0.4 });
  });

  it("sits on a box's top right corner and stays on the picture", () => {
    const inside = pinPlace({ kind: "box", id: "a", color: 0, box: { x: 0.5, y: 0.5, width: 0.2, height: 0.2 }, note: "" }, pin);
    expect(inside.x).toBeCloseTo(0.65);
    expect(inside.y).toBeCloseTo(0.4);
    const corner = pinPlace({ kind: "box", id: "a", color: 0, box: { x: 0.8, y: 0, width: 0.2, height: 0.2 }, note: "" }, pin);
    expect(corner.x).toBeCloseTo(0.9);
    expect(corner.y).toBe(0);
  });
});

describe("moveMark", () => {
  it("moves a spot and keeps it on the picture", () => {
    const spot = { kind: "spot" as const, id: "a", color: 0, at: { x: 0.5, y: 0.5 }, note: "sky" };
    expect(moveMark(spot, { x: 0.1, y: -0.2 })).toMatchObject({ at: { x: 0.6, y: 0.3 } });
    expect(moveMark(spot, { x: 0.9, y: -0.9 })).toMatchObject({ at: { x: 1, y: 0 } });
    expect(moveMark(spot, { x: 0.1, y: 0 }).note).toBe("sky");
  });

  it("moves a box whole, stopping at the picture's edges", () => {
    const box = { kind: "box" as const, id: "a", color: 0, box: { x: 0.2, y: 0.2, width: 0.3, height: 0.4 }, note: "" };
    const { box: moved } = moveMark(box, { x: 0.1, y: 0.1 }) as typeof box;
    expect(moved.x).toBeCloseTo(0.3);
    expect(moved.y).toBeCloseTo(0.3);
    expect(moved.width).toBe(0.3);
    expect(moveMark(box, { x: 0.9, y: -0.9 })).toMatchObject({ box: { x: 0.7, y: 0, width: 0.3, height: 0.4 } });
  });
});

describe("pinStacks", () => {
  it("stacks pins that sit close together and keeps the rest apart, in order", () => {
    const places = [{ x: 10, y: 10 }, { x: 100, y: 10 }, { x: 16, y: 4 }, { x: 10, y: 40 }];
    expect(pinStacks(places, 12)).toEqual([[0, 2], [1], [3]]);
  });

  it("measures from a stack's first pin, so a chain of near pins does not merge into one", () => {
    expect(pinStacks([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }], 12)).toEqual([[0, 1], [2]]);
  });
});

describe("markupRequest", () => {
  it("is nothing without marks", () => {
    expect(markupRequest([])).toBeNull();
  });

  it("numbers the comments in order and fills in empty ones", () => {
    let marks: Mark[] = [];
    marks = addMark(marks, { kind: "box", box: { x: 0, y: 0, width: 0.5, height: 0.5 }, note: "  make   this\nbigger " }, "a");
    marks = addMark(marks, { kind: "line", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, "b");
    marks = addMark(marks, { kind: "spot", at: { x: 0.5, y: 0.5 }, note: "" }, "c");
    expect(markupRequest(marks)).toBe([
      "Edit the attached picture where I marked it up.",
      "My pencil lines show where to make the change.",
      "Each number is a comment: a number on a dashed box is about everything in the box, a number on its own points at one spot.",
      "1. make this bigger",
      "2. (change this spot)",
      "Keep everything I didn't mark the same, and don't draw my marks into the result.",
    ].join("\n"));
  });

  it("asks for a change where the pencil went when there are only lines", () => {
    const request = markupRequest(addMark([], { kind: "line", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, "a"));
    expect(request).toContain("pencil lines");
    expect(request).not.toContain("Each number");
  });
});

describe("the marked-up picture", () => {
  it("is no bigger than 2048 pixels on its longer side", () => {
    expect(markedUpSize({ width: 4096, height: 1024 })).toEqual({ width: 2048, height: 512 });
    expect(markedUpSize({ width: 800, height: 600 })).toEqual({ width: 800, height: 600 });
  });

  it("is named after the original", () => {
    expect(markedUpName("poster.final.jpg", "image/png")).toBe("poster.final-marked-up.png");
    expect(markedUpName(".png", "image/jpeg")).toBe(".png-marked-up.jpg");
  });
});
