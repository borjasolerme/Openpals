import { describe, expect, it } from "vitest";

import { BOT_BODY_IDS, RETIRED_BODIES, botBodyId, botBodySchema, isRetiredBody } from "./bot-body.ts";
import { DEFAULT_MASCOT_BODY, MASCOT_BODY_IDS } from "./mascot-bodies.ts";

describe("bot bodies", () => {
  it("accepts every mascot body", () => {
    expect(BOT_BODY_IDS).toEqual(MASCOT_BODY_IDS);
    for (const id of BOT_BODY_IDS) expect(botBodySchema.parse(id)).toBe(id);
  });

  it("falls back to the default body for anything it does not know", () => {
    expect(botBodyId("comet")).toBe("comet");
    expect(botBodyId("hexagram")).toBe(DEFAULT_MASCOT_BODY);
    expect(botBodyId(undefined)).toBe(DEFAULT_MASCOT_BODY);
    expect(botBodyId(null)).toBe(DEFAULT_MASCOT_BODY);
    expect(botBodyId("toString")).toBe(DEFAULT_MASCOT_BODY);
  });

  it("reads every body an earlier version drew as a space form instead of rejecting it", () => {
    expect(Object.keys(RETIRED_BODIES).sort()).toEqual([
      "bat", "blob", "bookmark", "capsule", "cat", "circle", "cursor", "diamond", "drop", "envelope", "ghost",
      "hexagon", "monster", "mummy", "note", "pumpkin", "seal", "shield", "skull", "spider", "squircle", "stamp",
      "sticker", "tag", "ticket", "vampire", "witch",
    ]);
    for (const [id, form] of Object.entries(RETIRED_BODIES)) {
      expect(isRetiredBody(id)).toBe(true);
      expect(MASCOT_BODY_IDS).toContain(form);
      expect(botBodySchema.safeParse(id)).toEqual({ success: true, data: form });
      expect(botBodyId(id)).toBe(form);
    }
  });

  it("keeps each earlier body's character in its space form", () => {
    expect(DEFAULT_MASCOT_BODY).toBe("planet");
    expect(botBodyId("cursor")).toBe("planet");
    expect(botBodyId("blob")).toBe("asteroid");
    expect(botBodyId("drop")).toBe("comet");
    expect(botBodyId("diamond")).toBe("star");
    expect(botBodyId("hexagon")).toBe("sun");
    expect(botBodyId("capsule")).toBe("saucer");
    expect(botBodyId("pumpkin")).toBe("planet");
    expect(botBodyId("stamp")).toBe("planet");
    expect(botBodyId("ticket")).toBe("ringed");
    expect(botBodyId("note")).toBe("moon");
    expect(botBodyId("sticker")).toBe("asteroid");
  });

  it("still reads star, which is a space form too", () => {
    expect(isRetiredBody("star")).toBe(false);
    expect(botBodyId("star")).toBe("star");
  });

  it("never retires a body it still draws", () => {
    for (const id of MASCOT_BODY_IDS) expect(isRetiredBody(id)).toBe(false);
    expect(isRetiredBody(null)).toBe(false);
    expect(isRetiredBody("constructor")).toBe(false);
  });
});
