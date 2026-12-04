import { flatten } from "./geometry.ts"

/**
 * The space-form catalog outlines, as absolute cubic path data on a 200 x 200 stage. Plain
 * solid shapes with nothing drawn inside, so the bot's colour and its face carry them.
 *
 * Every form shares one stage and one core: the round part that carries the face has the
 * area of a circle of CORE_RADIUS, so forms read as the same size side by side. A ring, rays,
 * a tail, fins or a brim reach past the core and stay inside the stage.
 *
 * Cubics only: the phone's path parser understands `M`, `C` and `Z` and nothing else. A form
 * made of several parts is several closed subpaths filled nonzero as one shape; a ring's hole
 * is wound the other way.
 */

export const STAGE = 200
export const CORE_RADIUS = 80
export const CORE_AREA = Math.PI * CORE_RADIUS * CORE_RADIUS

export interface BodyDef {
  id: string
  name: string
  /** Absolute cubic path data: `M`, `C` and `Z` only. */
  d: string
  /** The one closed outline that carries the face, when the form reaches past it. */
  core?: string
  /** Drawn back to front in place of `d` when a part sits in front of the core or apart from it in a tint. */
  layers?: Layer[]
}

export interface Layer {
  d: string
  /** Lightens or darkens the bot's gradient so the part separates from the core. */
  tint?: "light" | "dark"
}

type Sextet = [number, number, number, number, number, number]

/** Quadratic control point to its exact cubic pair. */
function quadToCubic(
  x0: number, y0: number, cx: number, cy: number, x1: number, y1: number
): Sextet {
  return [
    x0 + (2 / 3) * (cx - x0), y0 + (2 / 3) * (cy - y0),
    x1 + (2 / 3) * (cx - x1), y1 + (2 / 3) * (cy - y1),
    x1, y1,
  ]
}

/** A straight run as a degenerate cubic, so the emitted path stays cubics-only. */
function lineToCubic(x0: number, y0: number, x1: number, y1: number): Sextet {
  return [
    x0 + (x1 - x0) / 3, y0 + (y1 - y0) / 3,
    x0 + (2 * (x1 - x0)) / 3, y0 + (2 * (y1 - y0)) / 3,
    x1, y1,
  ]
}

/** Circular-arc magic number: four cubics approximate a circle to ~0.02%. */
const KAPPA = 0.5522847498307936

/** Fixed-point, never exponent notation: the iOS parser reads every letter as a
 * command, so a stray `e` would corrupt the outline. */
function fmt(n: number): string {
  let s = n.toFixed(5)
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "")
  return s === "-0" ? "0" : s
}

/** Accumulates `M`/`C`/`Z`, closing the ring with a real cubic rather than leaning on `Z`. */
class Path {
  private parts: string[] = []
  private origin: [number, number] = [0, 0]
  private at: [number, number] = [0, 0]

  moveTo(x: number, y: number): Path {
    this.parts.push("M" + fmt(x) + " " + fmt(y))
    this.origin = [x, y]
    this.at = [x, y]
    return this
  }

  curveTo(c: Sextet): Path {
    this.parts.push("C" + c.map(fmt).join(" "))
    this.at = [c[4], c[5]]
    return this
  }

  lineTo(x: number, y: number): Path {
    return this.curveTo(lineToCubic(this.at[0], this.at[1], x, y))
  }

  quadTo(cx: number, cy: number, x: number, y: number): Path {
    return this.curveTo(quadToCubic(this.at[0], this.at[1], cx, cy, x, y))
  }

  /** A quarter ellipse to (x, y), bulging towards the box corner (kx, ky). Control
   * points go KAPPA of the way to the corner, not 2/3: a circle, not a parabola. */
  quarterTo(kx: number, ky: number, x: number, y: number): Path {
    const [x0, y0] = this.at
    return this.curveTo([
      x0 + (kx - x0) * KAPPA, y0 + (ky - y0) * KAPPA,
      x + (kx - x) * KAPPA, y + (ky - y) * KAPPA,
      x, y,
    ])
  }

  close(): string {
    const [x, y] = this.at
    const [sx, sy] = this.origin
    if (Math.abs(x - sx) > 1e-9 || Math.abs(y - sy) > 1e-9) this.lineTo(sx, sy)
    return this.parts.join("") + "Z"
  }
}

type Point = [number, number]

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

function circle(cx: number, cy: number, r: number): string {
  return ellipse(cx, cy, r, r)
}

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return new Path()
    .moveTo(cx + rx, cy)
    .quarterTo(cx + rx, cy + ry, cx, cy + ry)
    .quarterTo(cx - rx, cy + ry, cx - rx, cy)
    .quarterTo(cx - rx, cy - ry, cx, cy - ry)
    .quarterTo(cx + rx, cy - ry, cx + rx, cy)
    .close()
}

function mapPoints(d: string, f: (p: Point) => Point): string {
  return d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, xs: string, ys: string) => {
    const [x, y] = f([Number(xs), Number(ys)])
    return `${fmt(x)} ${fmt(y)}`
  })
}

function scale(d: string, k: number, [cx, cy]: Point = [100, 100]): string {
  return mapPoints(d, ([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k])
}

export function outlineArea(d: string): number {
  return Math.abs(flatten(d).reduce((sum, ring) => sum + signedArea(ring), 0))
}

export function signedArea(ring: Point[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]
    const [x1, y1] = ring[(i + 1) % ring.length]
    sum += x0 * y1 - x1 * y0
  }
  return sum / 2
}

export function outlineCentroid(d: string): Point {
  let [ax, ay, total] = [0, 0, 0]
  for (const ring of flatten(d)) {
    for (let i = 0; i < ring.length; i++) {
      const [x0, y0] = ring[i]
      const [x1, y1] = ring[(i + 1) % ring.length]
      const cross = x0 * y1 - x1 * y0
      total += cross
      ax += (x0 + x1) * cross
      ay += (y0 + y1) * cross
    }
  }
  return [ax / (3 * total), ay / (3 * total)]
}

function coreScale(d: string): number {
  return Math.sqrt(CORE_AREA / outlineArea(d))
}

function toCoreArea(d: string, centre: Point = [100, 100]): string {
  return scale(d, coreScale(d), centre)
}

/** A closed curve through `points`, smoothed as quadratics through the midpoints between them. */
function smoothRing(points: Point[]): string {
  const n = points.length
  const mid = (i: number): Point => {
    const c = points[i % n]
    const next = points[(i + 1) % n]
    return [(c[0] + next[0]) / 2, (c[1] + next[1]) / 2]
  }
  const p = new Path().moveTo(...mid(0))
  for (let i = 1; i <= n; i++) {
    const m = mid(i)
    const c = points[i % n]
    p.quadTo(c[0], c[1], m[0], m[1])
  }
  return p.close()
}

function radial(steps: number, radius: (angle: number) => number, squash = 1, [cx, cy]: Point = [100, 100]): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2
    const r = radius(a)
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash]
  })
}

/** An ellipse arc from angle `from` to `to` (radians, either direction), as cubics of at most a quarter turn each. */
function arcTo(p: Path, cx: number, cy: number, r: number, from: number, to: number, ry = r): Path {
  const turns = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2)))
  const step = (to - from) / turns
  const k = (4 / 3) * Math.tan(step / 4)
  for (let i = 0; i < turns; i++) {
    const a0 = from + step * i
    const a1 = a0 + step
    const [x0, y0] = [cx + r * Math.cos(a0), cy + ry * Math.sin(a0)]
    const [x1, y1] = [cx + r * Math.cos(a1), cy + ry * Math.sin(a1)]
    p.curveTo([
      x0 - k * r * Math.sin(a0), y0 + k * ry * Math.cos(a0),
      x1 + k * r * Math.sin(a1), y1 - k * ry * Math.cos(a1),
      x1, y1,
    ])
  }
  return p
}

/** A round core at (cx, cy) drawn to a point at `tip`: the core's arc away from the tip, closed by two tangents. */
function pointed([cx, cy]: Point, r: number, tip: Point, waist = 0): string {
  const axis = Math.atan2(tip[1] - cy, tip[0] - cx)
  const spread = Math.acos(r / Math.hypot(tip[0] - cx, tip[1] - cy))
  const on = (a: number): Point => [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  const [left, right] = [on(axis - spread), on(axis + spread)]
  const inward = (from: Point, to: Point): Point => lerp(lerp(from, to, 0.5), lerp(tip, [cx, cy], 0.45), waist)
  const [nearLeft, nearRight] = [lerp(tip, left, 0.1), lerp(tip, right, 0.1)]
  const p = new Path().moveTo(...left)
  p.quadTo(...inward(left, nearLeft), ...nearLeft)
  p.quadTo(...tip, ...nearRight)
  p.quadTo(...inward(nearRight, right), ...right)
  arcTo(p, cx, cy, r, axis + spread, axis - spread + Math.PI * 2)
  return p.close()
}

/** The front half of an elliptical band about (cx, cy): below the centre, from the outer edge to the inner one. */
function frontOfBand(cx: number, cy: number, [Ro, ro]: Point, [Ri, ri]: Point = [0, 0]): string {
  const p = new Path().moveTo(cx + Ro, cy)
  arcTo(p, cx, cy, Ro, 0, Math.PI, ro)
  if (Ri === 0) return p.close()
  p.lineTo(cx - Ri, cy)
  return arcTo(p, cx, cy, Ri, Math.PI, 0, ri).close()
}

/** A flat elliptical band: the outer ellipse with the inner one wound the other way, so nonzero leaves it open. */
function band(cx: number, cy: number, [Ro, ro]: Point, [Ri, ri]: Point): string {
  const hole = new Path().moveTo(cx + Ri, cy)
  return ellipse(cx, cy, Ro, ro) + arcTo(hole, cx, cy, Ri, 0, -Math.PI * 2, ri).close()
}

const R = CORE_RADIUS
const core = () => circle(100, 100, R)

function planet(): BodyDef {
  return { id: "planet", name: "Planet", d: core() }
}

/** A planet with a thin level ring passing behind its top and in front of its lower half, below the face. */
function ringed(): BodyDef {
  const [cx, cy] = [100, 134]
  const [outer, inner]: Point[] = [[99, 26], [87, 16]]
  const ring = band(cx, cy, outer, inner)
  const front = frontOfBand(cx, cy, outer, inner)
  return {
    id: "ringed",
    name: "Ringed planet",
    d: core() + ring,
    core: core(),
    layers: [{ d: ring, tint: "light" }, { d: core() }, { d: front, tint: "light" }],
  }
}

/** A thick crescent: a full moon with a smaller circle taken out of its upper right. */
function moon(): BodyDef {
  const [Rm, bx, by, r] = [96, 182, 36, 46]
  const d = Math.hypot(bx - 100, by - 100)
  const toward = Math.atan2(by - 100, bx - 100)
  const spread = Math.acos((Rm * Rm + d * d - r * r) / (2 * Rm * d))
  const outerFrom = toward + spread
  const outerTo = toward - spread + Math.PI * 2
  const start: Point = [100 + Rm * Math.cos(outerFrom), 100 + Rm * Math.sin(outerFrom)]
  const end: Point = [100 + Rm * Math.cos(outerTo), 100 + Rm * Math.sin(outerTo)]
  const biteFrom = Math.atan2(end[1] - by, end[0] - bx)
  let biteTo = Math.atan2(start[1] - by, start[0] - bx)
  if (biteTo > biteFrom) biteTo -= Math.PI * 2
  const p = new Path().moveTo(...start)
  arcTo(p, 100, 100, Rm, outerFrom, outerTo)
  arcTo(p, bx, by, r, biteFrom, biteTo)
  return { id: "moon", name: "Moon", d: toCoreArea(p.close()) }
}

function star(): BodyDef {
  const points: Point[] = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 === 0 ? 100 : 64
    return [100 + Math.cos(a) * r, 104 + Math.sin(a) * r]
  })
  const p = new Path()
  points.forEach((corner, i) => {
    const prev = points[(i + 9) % 10]
    const next = points[(i + 1) % 10]
    const round = i % 2 === 0 ? 0.3 : 0.2
    const a = lerp(corner, prev, round)
    const b = lerp(corner, next, round)
    if (i === 0) p.moveTo(...a)
    else p.lineTo(...a)
    p.quadTo(corner[0], corner[1], b[0], b[1])
  })
  return { id: "star", name: "Star", d: toCoreArea(p.close(), [100, 104]) }
}

/** A round head with a short tail tapering to a soft point, up and to the left. */
function comet(): BodyDef {
  return { id: "comet", name: "Comet", d: pointed([112, 112], R, [14, 14], 0.18), core: circle(112, 112, R) }
}

/** A round sun with a soft scalloped edge. */
function sun(): BodyDef {
  return { id: "sun", name: "Sun", d: toCoreArea(smoothRing(radial(144, a => 90 + 7 * Math.cos(a * 12)))) }
}

function asteroid(): BodyDef {
  const ring = radial(28, a => 94 * (1 + 0.07 * Math.sin(a * 3 + 0.6) + 0.05 * Math.sin(a * 5 - 1.1) + 0.04 * Math.sin(a * 2 + 2.2)), 0.9)
  return { id: "asteroid", name: "Asteroid", d: toCoreArea(smoothRing(ring)) }
}

/** A round dome sitting in a flat brim: the brim's back half behind the dome, its front half before it. */
function saucer(): BodyDef {
  const dome = circle(100, 82, R)
  const by = 146
  const radii: Point = [99, 22]
  const brim = ellipse(100, by, ...radii)
  return {
    id: "saucer",
    name: "Saucer",
    d: dome + brim,
    core: dome,
    layers: [{ d: brim, tint: "dark" }, { d: dome }, { d: frontOfBand(100, by, radii), tint: "dark" }],
  }
}

/** An upright rocket: a round-bottomed hull with a soft nose, and a fin either side and a short flame tucked behind it. */
function rocket(): BodyDef {
  const [w, top, bottom] = [62, 34, 150]
  const body = new Path().moveTo(100 + w, bottom - w)
  arcTo(body, 100, bottom - w, w, 0, Math.PI)
  body.lineTo(100 - w, top + 40).quadTo(100 - w + 6, top, 100, top - 14).quadTo(100 + w - 6, top, 100 + w, top + 40)
  const hull = body.close()
  const finRight: Point[] = [[100 + w - 10, bottom - 70], [100 + w + 16, bottom - 30], [100 + w + 16, bottom + 18], [100 + w - 12, bottom - 8]]
  const finLeft = finRight.map(([x, y]): Point => [200 - x, y]).reverse()
  const flame: Point[] = [[86, bottom - 6], [114, bottom - 6], [108, bottom + 18], [100, bottom + 24], [92, bottom + 18]]
  const k = coreScale(hull)
  const [shell, fins, fire] = [hull, smoothRing(finRight) + smoothRing(finLeft), smoothRing(flame)].map(d => scale(d, k))
  const ys = flatten(shell + fins + fire).flat().map(p => p[1])
  const lift = 100 - (Math.min(...ys) + Math.max(...ys)) / 2
  const [hullD, finsD, flameD] = [shell, fins, fire].map(d => mapPoints(d, ([x, y]) => [x, y + lift]))
  return {
    id: "rocket",
    name: "Rocket",
    d: hullD + finsD + flameD,
    core: hullD,
    layers: [{ d: flameD, tint: "light" }, { d: finsD, tint: "dark" }, { d: hullD }],
  }
}

/** A soft cloud of nebula: a flat-bottomed puff with three round swells on top. */
function nebula(): BodyDef {
  const ring = radial(120, a => {
    const up = Math.max(0, -Math.sin(a))
    return 86 + 14 * up * Math.pow(Math.abs(Math.cos(a * 3)), 0.8) - 18 * Math.max(0, Math.sin(a)) ** 2
  }, 0.86)
  return { id: "nebula", name: "Nebula", d: toCoreArea(smoothRing(ring)) }
}

/** The forms in the order the catalog persists them. `planet` is the default, so it leads. */
export const BODY_DEFS: BodyDef[] = [
  planet(), ringed(), moon(), star(), comet(), sun(), asteroid(), saucer(), rocket(), nebula(),
]

export const BODY_IDS: string[] = BODY_DEFS.map(s => s.id)
