import { describe, expect, it } from "vitest";

import {
  DEFAULT_MASCOT_BODY,
  MASCOT_BODIES,
  MASCOT_BODY_IDS,
  mascotBodySchema,
} from "../../shared/mascot-bodies.ts";

describe("the generated catalog", () => {
  it("carries the ten space forms", () => {
    expect(MASCOT_BODY_IDS).toEqual(["planet", "ringed", "moon", "star", "comet", "sun", "asteroid", "saucer", "rocket", "nebula"]);
    for (const id of MASCOT_BODY_IDS) expect(MASCOT_BODIES[id].id).toBe(id);
  });

  it("defaults to the planet", () => {
    expect(DEFAULT_MASCOT_BODY).toBe("planet");
  });

  it("fills every body with the bot's gradient, tinted only lighter or darker, and no hue of its own", () => {
    for (const id of MASCOT_BODY_IDS) {
      const entry = MASCOT_BODIES[id];
      expect(entry.body, id).toMatch(
        /^(<path fill="\{\{GRADIENT\}\}" d="M[^"]+"\/>(<path fill="#(fff|000)" fill-opacity="\.\d+" d="M[^"]+"\/>)?)+$/
      );
      expect(entry.clip, id).not.toContain("fill=");
      expect(entry.fit, id).toMatch(/^translate\(/);
      expect(entry.name.length, id).toBeGreaterThan(0);
    }
  });

  it("places every face inside its body", () => {
    for (const id of MASCOT_BODY_IDS) {
      const { anchor } = MASCOT_BODIES[id];
      expect(anchor.scale, id).toBeGreaterThan(0);
      expect(anchor.scale, id).toBeLessThanOrEqual(1);
      expect(anchor.x, id).toBeGreaterThan(0);
      expect(anchor.y, id).toBeGreaterThan(0);
    }
  });

  it("clamps every face to one shared size", () => {
    const scales = new Set(MASCOT_BODY_IDS.map(id => MASCOT_BODIES[id].anchor.scale));
    expect([...scales]).toHaveLength(1);
  });

  it("exposes a schema that rejects an unknown id", () => {
    expect(mascotBodySchema.safeParse("comet").success).toBe(true);
    expect(mascotBodySchema.safeParse("cursor").success).toBe(false);
  });
});
