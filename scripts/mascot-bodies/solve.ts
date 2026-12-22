/**
 * Where the face goes and how big it can be: every expression point must sit
 * inside the silhouette with clearance, and the face is an anchor plus a uniform
 * scale.
 */

import {
  EXPRESSIONS,
  FACE_CENTRE,
  GAZE,
  GAZE_TRAVEL,
} from "../../src/components/cursor-face-data.ts"
import { sampleSdf, type Sdf } from "./sdf.ts"

/** Required clearance from the silhouette edge, in face-space units. */
const PAD = 2

/** One expression's points in face space, relative to FACE_CENTRE, x and y interleaved. */
type Cloud = Float32Array

export interface Aim {
  x: number
  y: number
}

export const LOOK_AIMS: Aim[] = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2
  return { x: Math.cos(a), y: Math.sin(a) }
})

/** `lookAround` and `aim` must match what the engine renders: aiming the eyes at
 * an edge moves every face point toward it. */
export function buildClouds(
  lookAround: number,
  aim: Aim = { x: 0, y: 0 },
  reach = 1
): Cloud[] {
  const aimX = clamp(aim.x, -1, 1) * GAZE_TRAVEL.x * reach
  const aimY = clamp(aim.y, -1, 1) * GAZE_TRAVEL.y * reach
  return EXPRESSIONS.map((ex, k) => {
    const ox = GAZE[k][0] * lookAround + aimX - FACE_CENTRE[0]
    const oy = GAZE[k][1] * lookAround + aimY - FACE_CENTRE[1]
    return new Float32Array(ex.flat().flatMap(([x, y]) => [x + ox, y + oy]))
  })
}

/** Worst clearance for one expression at a placement. Stops early once it fails. */
function clearanceOf(cloud: Cloud, sdf: Sdf, ax: number, ay: number, scale: number): number {
  let worst = Infinity
  for (let i = 0; i < cloud.length; i += 2) {
    const margin = sampleSdf(sdf, ax + cloud[i] * scale, ay + cloud[i + 1] * scale) - PAD
    if (margin < worst) {
      worst = margin
      if (worst < 0) return worst
    }
  }
  return worst
}

function worstAcross(clouds: Cloud[], sdf: Sdf, ax: number, ay: number, scale: number): number {
  let worst = Infinity
  for (const cloud of clouds) {
    const c = clearanceOf(cloud, sdf, ax, ay, scale)
    if (c < worst) {
      worst = c
      if (worst < 0) return worst
    }
  }
  return worst
}

/** Largest scale that still fits at this anchor, or 0 if even a tiny face won't. */
export function maxScaleAt(clouds: Cloud[], sdf: Sdf, ax: number, ay: number, cap: number): number {
  if (worstAcross(clouds, sdf, ax, ay, 0.02) < 0) return 0
  let lo = 0.02
  let hi = cap
  if (worstAcross(clouds, sdf, ax, ay, hi) >= 0) return hi
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2
    if (worstAcross(clouds, sdf, ax, ay, mid) >= 0) lo = mid
    else hi = mid
  }
  return lo
}

/** Which expressions clip at a given placement, and by how much. */
export function report(
  clouds: Cloud[],
  sdf: Sdf,
  anchor: { x: number; y: number; scale: number }
): { clipping: number[]; clearance: number } {
  const clipping: number[] = []
  let clearance = Infinity
  clouds.forEach((cloud, i) => {
    const c = clearanceOf(cloud, sdf, anchor.x, anchor.y, anchor.scale)
    if (c < 0) clipping.push(i)
    if (c < clearance) clearance = c
  })
  return { clipping, clearance: Math.round(clearance * 10) / 10 }
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
