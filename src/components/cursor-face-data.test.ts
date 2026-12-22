import { describe, expect, it } from "vitest";

import {
  EXPRESSIONS,
  EXPRESSION_COUNT,
  FACE_BOX,
  FACE_CENTRE,
  GAZE,
  GAZE_TRAVEL,
  SMILING,
} from "./cursor-face-data";

describe("cursor face data", () => {
  it("carries one entry per expression in every table", () => {
    expect(EXPRESSION_COUNT).toBe(26);
    expect(EXPRESSIONS).toHaveLength(26);
    expect(GAZE).toHaveLength(26);
  });

  it("gives every expression two eye rings of 48 points", () => {
    for (const expression of EXPRESSIONS) {
      expect(expression).toHaveLength(2);
      for (const ring of expression) expect(ring).toHaveLength(48);
    }
  });

  it("keeps the face-space constants the renderer and the generator agree on", () => {
    expect(FACE_BOX).toBe(228.541);
    expect(FACE_CENTRE).toEqual([120, 122.5]);
    expect(GAZE_TRAVEL).toEqual({ x: 20, y: 12 });
  });

  it("smiles with two level arcs, higher in the middle than at their ends", () => {
    const tops = EXPRESSIONS[SMILING].map((ring) => ring.reduce((top, point) => (point[1] < top[1] ? point : top)));
    expect(tops[0][1]).toBeCloseTo(tops[1][1]);
    EXPRESSIONS[SMILING].forEach((ring, eye) => {
      const xs = ring.map((point) => point[0]);
      expect(tops[eye][0]).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 0);
    });
  });
});
