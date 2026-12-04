import { describe, expect, it } from "vitest";

import { BODY_DEFS, BODY_IDS, CORE_AREA, STAGE, outlineArea, signedArea } from "./builders.ts";
import { boundsOf, flatten } from "./geometry.ts";

const EXPECTED_IDS = ["planet", "ringed", "moon", "star", "comet", "sun", "asteroid", "saucer", "rocket", "nebula"];

describe("body builders", () => {
  it("produces the catalog in its persisted order, planet first", () => {
    expect(BODY_IDS).toEqual(EXPECTED_IDS);
  });

  it("emits only absolute M, C and Z, which is all the iOS parser understands", () => {
    for (const body of BODY_DEFS) {
      const commands = body.d.match(/[A-Za-z]/g) ?? [];
      const unique = [...new Set(commands)].sort();
      expect(unique, `${body.id} uses unsupported commands`).toEqual(["C", "M", "Z"]);
    }
  });

  it("starts every outline with a move and closes it", () => {
    for (const body of BODY_DEFS) {
      expect(body.d.trimStart().startsWith("M"), body.id).toBe(true);
      expect(body.d.trimEnd().endsWith("Z"), body.id).toBe(true);
    }
  });

  it("gives every curve six numbers", () => {
    for (const body of BODY_DEFS) {
      const curves = body.d.replace(/Z?M-?\d+(?:\.\d+)? -?\d+(?:\.\d+)?/g, "").replace(/Z/g, "")
      for (const segment of curves.split("C").slice(1)) {
        const numbers = segment.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? [];
        expect(numbers.length % 6, `${body.id} has a ragged curve`).toBe(0);
      }
    }
  });

  it("keeps every form on the shared stage and every core inside its form", () => {
    for (const body of BODY_DEFS) {
      const outline = boundsOf(flatten(body.d));
      expect(Math.min(outline.minX, outline.minY), body.id).toBeGreaterThanOrEqual(0);
      expect(Math.max(outline.maxX, outline.maxY), body.id).toBeLessThanOrEqual(STAGE);
      if (!body.core) continue;
      const core = boundsOf(flatten(body.core));
      expect(core.minX, body.id).toBeGreaterThanOrEqual(outline.minX - 0.1);
      expect(core.minY, body.id).toBeGreaterThanOrEqual(outline.minY - 0.1);
      expect(core.maxX, body.id).toBeLessThanOrEqual(outline.maxX + 0.1);
      expect(core.maxY, body.id).toBeLessThanOrEqual(outline.maxY + 0.1);
    }
  });

  it("gives every form a core of the same size, so they read as one size side by side", () => {
    for (const body of BODY_DEFS) {
      expect(outlineArea(body.core ?? body.d) / CORE_AREA, body.id).toBeCloseTo(1, 1);
    }
  });

  it("draws plain solid shapes: every closed subpath is a part, or a hole wound the other way inside one", () => {
    for (const body of BODY_DEFS) {
      expect(Object.keys(body).every(key => ["id", "name", "d", "core", "layers"].includes(key)), body.id).toBe(true);
      const rings = flatten(body.d);
      const part = Math.sign(signedArea(rings[0]));
      const parts = rings.filter(ring => Math.sign(signedArea(ring)) === part).map(ring => boundsOf([ring]));
      for (const hole of rings.filter(ring => Math.sign(signedArea(ring)) !== part).map(ring => boundsOf([ring]))) {
        const inside = parts.some(p => p.minX <= hole.minX && p.minY <= hole.minY && p.maxX >= hole.maxX && p.maxY >= hole.maxY);
        expect(inside, body.id).toBe(true);
      }
    }
  });

  it("draws every layer as a part of the form, with the core among them", () => {
    for (const body of BODY_DEFS.filter(def => def.layers)) {
      const outline = boundsOf(flatten(body.d));
      expect(body.layers.some(layer => layer.d === (body.core ?? body.d)), body.id).toBe(true);
      for (const layer of body.layers) {
        expect([undefined, "light", "dark"], body.id).toContain(layer.tint);
        const part = boundsOf(flatten(layer.d));
        expect(part.minX, body.id).toBeGreaterThanOrEqual(outline.minX - 0.1);
        expect(part.minY, body.id).toBeGreaterThanOrEqual(outline.minY - 0.1);
        expect(part.maxX, body.id).toBeLessThanOrEqual(outline.maxX + 0.1);
        expect(part.maxY, body.id).toBeLessThanOrEqual(outline.maxY + 0.1);
      }
    }
  });
});
