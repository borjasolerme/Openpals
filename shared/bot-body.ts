/** Every body a bot can wear, read from anything persisted, imported or streamed. */

import { z } from "zod";

import { DEFAULT_MASCOT_BODY, MASCOT_BODY_IDS, type MascotBodyId } from "./mascot-bodies.ts";

export const BOT_BODY_IDS = MASCOT_BODY_IDS;

export type BotBodyId = MascotBodyId;

/** Body ids this version no longer draws, each with the form a bot saved in it wears now. */
export const RETIRED_BODIES = {
  cursor: "planet",
  blob: "asteroid",
  circle: "planet",
  squircle: "ringed",
  capsule: "saucer",
  drop: "comet",
  shield: "moon",
  hexagon: "sun",
  diamond: "star",
  pumpkin: "planet",
  ghost: "planet",
  witch: "planet",
  bat: "planet",
  cat: "planet",
  skull: "planet",
  monster: "planet",
  mummy: "planet",
  vampire: "planet",
  spider: "planet",
  stamp: "planet",
  envelope: "saucer",
  note: "moon",
  tag: "comet",
  ticket: "ringed",
  seal: "sun",
  bookmark: "star",
  sticker: "asteroid",
} as const satisfies Record<string, BotBodyId>;

export type RetiredBodyId = keyof typeof RETIRED_BODIES;

export function isRetiredBody(value: unknown): value is RetiredBodyId {
  return typeof value === "string" && Object.hasOwn(RETIRED_BODIES, value);
}

export const botBodySchema = z.preprocess(
  (value) => (isRetiredBody(value) ? RETIRED_BODIES[value] : value),
  z.enum(BOT_BODY_IDS),
);

/** Runtime-safe read of an untrusted persisted or streamed body id. */
export function botBodyId(value: unknown): BotBodyId {
  return botBodySchema.safeParse(value).data ?? DEFAULT_MASCOT_BODY;
}
