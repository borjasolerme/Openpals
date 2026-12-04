/**
 * Draws the Openpals app icon, menu-bar glyph and macOS install window from the
 * mascot catalog, then writes every raster the app and its installers ship.
 *
 *   pnpm gen:icons                       every shipped icon and the DMG background
 *   pnpm gen:icons --preview <dir>       also both marks, each as an icon and a menu-bar glyph, for the brand preview page
 */
import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { Resvg } from "@resvg/resvg-js"

import { BODY_DEFS, STAGE } from "./mascot-bodies/builders.ts"
import { applyFit, boundsOf, fitTransform, flatten, type Bounds } from "./mascot-bodies/geometry.ts"
import { MASCOT_BODIES, type MascotBodyId } from "../shared/mascot-bodies.ts"
import {
  EXPRESSIONS,
  FACE_CENTRE,
  MOUTHS,
  mouthFrame,
  mouthPath,
  ringCentre,
  ringPath,
} from "../src/components/cursor-face-data.ts"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")

/** The app's own eye scale and mouth weight, so the icon wears the face the app animates. */
const EYE_SCALE = 1.12
const MOUTH_WEIGHT = 11
const CALM = 1
const GLAD = 19

const INK = "#161616"
const WHITE: [string, string, string] = ["#ffffff", "#ffffff", "#e6e6e3"]

const num = (n: number) => String(Math.round(n * 1000) / 1000)

/**
 * An icon mark drawn on the 200 x 200 body stage: its outline, any faint printed line on it,
 * and where its face sits in face-box units once the outline is fitted, as the app places a bot's.
 */
interface Mark {
  name: string
  d: string
  /** The catalog's layered body markup, when the mark is a bot's form; `d` alone is its silhouette. */
  body?: string
  printed?: string
  /** The box the mark is placed by: the whole stage for a bot's form, so every form keeps the same core. */
  bounds: Bounds
  /** Stage to face box, as the app fits the shape. */
  fit: ReturnType<typeof fitTransform>
  anchor: { x: number; y: number; scale: number }
}

const STAGE_BOUNDS = { minX: 0, minY: 0, maxX: STAGE, maxY: STAGE }

function bodyMark(id: MascotBodyId): Mark {
  const def = BODY_DEFS.find(body => body.id === id)!
  const { body, anchor } = MASCOT_BODIES[id]
  return { name: def.name, d: def.d, body, bounds: STAGE_BOUNDS, fit: fitTransform(STAGE_BOUNDS), anchor }
}

/** A form placed by its own outline rather than the stage, so it sits in the middle of a tile at the stage's scale. */
function iconMark(id: MascotBodyId): Mark {
  const mark = bodyMark(id)
  return { ...mark, bounds: boundsOf(flatten(mark.d)) }
}

/** A postage stamp: a card with round perforation bites along every edge and a faint printed frame. */
function stampMark(): Mark {
  const [x0, y0, x1, y1] = [34, 22, 166, 178]
  const bite = 8.5
  const edge = (from: [number, number], to: [number, number], count: number): string => {
    let d = ""
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      const [cx, cy] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
      const len = Math.hypot(to[0] - from[0], to[1] - from[1])
      const [ux, uy] = [(to[0] - from[0]) / len, (to[1] - from[1]) / len]
      d += `L${num(cx - ux * bite)} ${num(cy - uy * bite)}A${bite} ${bite} 0 0 0 ${num(cx + ux * bite)} ${num(cy + uy * bite)}`
    }
    return d + `L${to[0]} ${to[1]}`
  }
  const d =
    `M${x0} ${y0}` + edge([x0, y0], [x1, y0], 5) + edge([x1, y0], [x1, y1], 6) +
    edge([x1, y1], [x0, y1], 5) + edge([x0, y1], [x0, y0], 6) + "Z"
  const inset = 17
  const printed = `M${x0 + inset + 3} ${y0 + inset}H${x1 - inset - 3}A3 3 0 0 1 ${x1 - inset} ${y0 + inset + 3}V${y1 - inset - 3}A3 3 0 0 1 ${x1 - inset - 3} ${y1 - inset}H${x0 + inset + 3}A3 3 0 0 1 ${x0 + inset} ${y1 - inset - 3}V${y0 + inset + 3}A3 3 0 0 1 ${x0 + inset + 3} ${y0 + inset}Z`
  const bounds = { minX: x0, minY: y0, maxX: x1, maxY: y1 }
  const fit = fitTransform(bounds)
  return { name: "Stamp", d, printed, bounds, fit, anchor: { x: 100 * fit.scale + fit.tx, y: 100 * fit.scale + fit.ty, scale: 0.7 } }
}

const MARKS = { nebula: iconMark("nebula"), planet: iconMark("planet"), stamp: stampMark() }
type MarkId = keyof typeof MARKS

/** The mark every shipped icon wears. The others are drawn for the brand preview only. */
const APPLIED: MarkId = "nebula"

function face(expression: number, ink: string): string {
  const rings = EXPRESSIONS[expression]
  const spec = MOUTHS[expression]
  const eyes = rings.map(ring => {
    const [cx, cy] = ringCentre(ring)
    return `<path d="${ringPath(ring)}" fill="${ink}" transform="translate(${num(cx)} ${num(cy)}) scale(${EYE_SCALE}) translate(${num(-cx)} ${num(-cy)})"/>`
  })
  const mouth = `<path d="${mouthPath(mouthFrame(rings, spec), spec)}" fill="none" stroke="${ink}" stroke-width="${MOUTH_WEIGHT}" stroke-linecap="round"/>`
  return eyes.join("") + mouth
}

const faceAt = (anchor: Mark["anchor"], expression: number, ink: string, grow = 1) =>
  `<g transform="translate(${anchor.x} ${anchor.y}) scale(${anchor.scale * grow}) translate(${-FACE_CENTRE[0]} ${-FACE_CENTRE[1]})">${face(expression, ink)}</g>`

/** A mark in face-box units, filled with a three-stop gradient the way CursorAvatar fills a bot, face on top. */
function figure(mark: Mark, gradient: [string, string, string], ink: string, uid: string, expression = CALM): string {
  const { fit } = mark
  return (
    `<defs><linearGradient id="${uid}" x1="1" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${gradient[0]}"/><stop offset=".55" stop-color="${gradient[1]}"/><stop offset="1" stop-color="${gradient[2]}"/>` +
    `</linearGradient></defs>` +
    `<g transform="${fit.transform}">${mark.body ? mark.body.replaceAll("{{GRADIENT}}", `url(#${uid})`) : `<path d="${mark.d}" fill="url(#${uid})"/>`}` +
    (mark.printed ? `<path d="${mark.printed}" fill="none" stroke="${ink}" stroke-opacity=".3" stroke-width="2.5"/>` : "") +
    `</g>` +
    faceAt(mark.anchor, expression, ink)
  )
}

/** Centres `art`, drawn in face-box units for `mark`, at (x, y), `height` pixels tall, turned `turn` degrees. */
function placeAt(mark: Mark, x: number, y: number, height: number, turn: number, art: string): string {
  const { fit } = mark
  const box = boundsOf(applyFit([[[mark.bounds.minX, mark.bounds.minY], [mark.bounds.maxX, mark.bounds.maxY]]], fit))
  const k = height / (box.maxY - box.minY)
  return `<g transform="translate(${num(x)} ${num(y)}) rotate(${turn}) scale(${num(k)}) translate(${num(-(box.minX + box.maxX) / 2)} ${num(-(box.minY + box.maxY) / 2)})">${art}</g>`
}

const solid = (mark: Mark, fill: string) => `<path d="${mark.d}" transform="${mark.fit.transform}" fill="${fill}"/>`

/** The icon on a 1024 black tile with corner radius `radius`; 0 fills the square for platforms that mask it themselves. */
function iconArt(id: MarkId, radius: number): string {
  const mark = MARKS[id]
  const tile =
    `<defs>` +
    `<linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2a2a"/><stop offset="1" stop-color="#050505"/></linearGradient>` +
    `<filter id="lift" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>` +
    `</defs>` +
    `<rect width="1024" height="1024" rx="${radius}" fill="url(#tile)"/>`
  if (id === "stamp") {
    return (
      tile +
      placeAt(mark, 566, 482, 640, 11, solid(mark, "#303032")) +
      `<g filter="url(#lift)" opacity=".75">${placeAt(mark, 500, 548, 680, -3, solid(mark, "#000"))}</g>` +
      placeAt(mark, 500, 520, 680, -3, figure(mark, WHITE, INK, "front", GLAD))
    )
  }
  const height = (ICON_STAGE * (mark.bounds.maxY - mark.bounds.minY)) / STAGE
  const moon = MARKS.planet
  return (
    tile +
    (id === "planet" ? placeAt(moon, 790, 262, 152, 0, solid(moon, "#3a3a3c")) : "") +
    `<g filter="url(#lift)" opacity=".75">${placeAt(mark, 500, 536, height, 0, solid(mark, "#000"))}</g>` +
    placeAt(mark, 500, 512, height, 0, figure(mark, WHITE, INK, "front", GLAD))
  )
}

/** Pixels per stage on the 1024 tile: every form is drawn at the scale that makes the planet 640 across. */
const ICON_STAGE = 800

function iconSvg(id: MarkId, variant: "grid" | "full" | "square"): string {
  const what = {
    nebula: "A white nebula cloud with a face",
    planet: "A white planet with a face and a small grey moon",
    stamp: "A white postage stamp with a face",
  }[id]
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img"><title>Openpals</title><desc>${what}, on a black tile.</desc>`
  if (variant === "square") return `${open}${iconArt(id, 0)}</svg>\n`
  if (variant === "full") return `${open}${iconArt(id, 224)}</svg>\n`
  // macOS draws app icons on an 824 x 824 body inside the 1024 canvas, corner radius 185.4.
  return `${open}<g transform="translate(100 100) scale(0.8046875)">${iconArt(id, 230.4)}</g></svg>\n`
}

/** The menu-bar glyph: the mark in black with its face cut through, which macOS tints as a template image. */
function traySvg(id: MarkId): string {
  const mark = MARKS[id]
  const { minX, minY, maxX, maxY } = mark.bounds
  const place = (art: string) => placeAt(mark, 9, 9, (17 * (maxY - minY)) / Math.max(maxX - minX, maxY - minY), 0, art)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">` +
    `<defs><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="18" height="18"><rect width="18" height="18" fill="#fff"/>` +
    place(faceAt(mark.anchor, CALM, "#000", 1.15)) +
    `</mask></defs>` +
    `<g mask="url(#cut)">${place(solid(mark, "#000"))}</g>` +
    `</svg>\n`
  )
}

/** Bot colours from the app's palette, shaded the way the app shades a bot: lightened, as is, darkened. */
const CAST_COLORS: Record<string, string> = { blue: "#377FE6", coral: "#E5634E", purple: "#8057C8", yellow: "#D8A729", teal: "#01A492", pink: "#D84F8B", green: "#009957", orange: "#E78531", cyan: "#0EA5C6" }

function mix(hex: string, toward: string, t: number): string {
  const a = Number.parseInt(hex.slice(1), 16)
  const b = Number.parseInt(toward.slice(1), 16)
  const channel = (shift: number) => Math.round(((a >> shift) & 0xff) + (((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * t)
  return `#${[channel(16), channel(8), channel(0)].map(part => part.toString(16).padStart(2, "0")).join("")}`
}

const shade = (hex: string): [string, string, string] => [mix(hex, "#ffffff", 0.55), hex, mix(hex, "#000000", 0.42)]

const CAST: Array<[MascotBodyId, keyof typeof CAST_COLORS, number, number, number, number]> = [
  ["ringed", "purple", 48, 388, 70, CALM],
  ["moon", "yellow", 126, 398, 70, GLAD],
  ["comet", "coral", 204, 388, 70, CALM],
  ["sun", "teal", 282, 398, 70, GLAD],
  ["asteroid", "pink", 360, 388, 70, CALM],
  ["rocket", "orange", 438, 398, 70, GLAD],
  ["star", "blue", 516, 388, 70, CALM],
  ["nebula", "cyan", 594, 398, 70, GLAD],
  ["saucer", "green", 672, 388, 70, CALM],
]

/** The macOS install window, 720 x 440 pt, drawn around the icon centres in electron-builder.yml (180, 206) and (540, 206). */
function dmgSvg(): string {
  const caption = readFileSync(join(ROOT, "build/dmg/drag-me-in.svg"), "utf8").replace(/<\/?svg[^>]*>/g, "").trim()
  const sky = Array.from({ length: 34 }, (_, i) => {
    const x = (i * 211) % 700 + 10
    const y = (i * 97) % 300 + 12
    return `<circle cx="${x}" cy="${y}" r="${i % 5 === 0 ? 1.6 : 1}" fill="${INK}" fill-opacity="${i % 3 === 0 ? 0.22 : 0.12}"/>`
  }).join("")
  const orbit =
    `<path d="M262 140 C 300 64, 420 58, 462 132" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="0.5 11"/>` +
    `<path d="M440 124 L463 135 L470 110" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`
  const cast = CAST.map(([id, color, x, y, height, expression], i) => {
    const mark = bodyMark(id)
    return placeAt(mark, x, y, height, 0, figure(mark, shade(CAST_COLORS[color]), "#ffffff", `cast${i}`, expression))
  }).join("")
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="440" viewBox="0 0 720 440">` +
    `<rect width="720" height="440" fill="#f6f5f1"/>${sky}` +
    orbit +
    `<g color="${INK}" transform="translate(-6 -22)">${caption}</g>` +
    cast +
    `</svg>\n`
  )
}

function png(svg: string, width: number): Buffer {
  return new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } }).render().asPng()
}

/** A Windows .ico holding PNG images, which Windows Vista and later read. */
function ico(images: Array<[number, Buffer]>): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = 6 + images.length * 16
  const entries = images.map(([size, data]) => {
    const entry = Buffer.alloc(16)
    entry[0] = size >= 256 ? 0 : size
    entry[1] = size >= 256 ? 0 : size
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt32LE(offset, 12)
    offset += data.length
    return entry
  })
  return Buffer.concat([header, ...entries, ...images.map(([, data]) => data)])
}

/** An Apple .icns of PNG elements, by Apple's OSType for each pixel size. */
function icns(images: Array<[string, Buffer]>): Buffer {
  const elements = images.map(([type, data]) => {
    const head = Buffer.alloc(8)
    head.write(type, 0, "latin1")
    head.writeUInt32BE(data.length + 8, 4)
    return Buffer.concat([head, data])
  })
  const head = Buffer.alloc(8)
  head.write("icns", 0, "latin1")
  head.writeUInt32BE(8 + elements.reduce((sum, element) => sum + element.length, 0), 4)
  return Buffer.concat([head, ...elements])
}

function write(path: string, contents: string | Buffer): void {
  const target = resolve(ROOT, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, contents)
  console.log(`wrote ${path}`)
}

function main(argv: string[]): void {
  const grid = iconSvg(APPLIED, "grid")
  const sizes = new Map<number, Buffer>()
  const at = (size: number) => sizes.get(size) ?? sizes.set(size, png(grid, size)).get(size)!

  write("public/app-icon.svg", iconSvg(APPLIED, "full"))
  write("public/app-icon-192.png", at(192))
  write("public/app-icon-512.png", at(512))
  write("public/apple-touch-icon.png", png(iconSvg(APPLIED, "square"), 180))

  write("build/icon.svg", grid)
  write("build/icon-1024.png", at(1024))
  for (const base of [16, 32, 64, 128, 256, 512]) {
    write(`build/icon.iconset/icon_${base}x${base}.png`, at(base))
    write(`build/icon.iconset/icon_${base}x${base}@2x.png`, at(base * 2))
  }
  write("build/icon.icns", icns([
    ["icp4", at(16)], ["icp5", at(32)], ["icp6", at(48)], ["ic07", at(128)], ["ic08", at(256)],
    ["ic09", at(512)], ["ic10", at(1024)], ["ic11", at(32)], ["ic12", at(64)], ["ic13", at(256)], ["ic14", at(512)],
  ]))
  write("build/icon.ico", ico([16, 24, 32, 48, 64, 128, 256].map(size => [size, at(size)])))
  write("electron/resources/app-icon.png", at(1024))

  const tray = traySvg(APPLIED)
  write("electron/resources/trayTemplate.png", png(tray, 18))
  write("electron/resources/trayTemplate@2x.png", png(tray, 36))

  write("build/dmg/background.svg", dmgSvg())
  execFileSync(process.execPath, [join(ROOT, "build/dmg/render.mjs")], { stdio: "inherit" })

  const preview = argv.indexOf("--preview")
  if (preview >= 0) {
    const dir = argv[preview + 1]
    if (!dir) throw new Error("--preview needs a directory")
    for (const id of Object.keys(MARKS) as MarkId[]) {
      write(join(dir, `icon-${id}.svg`), iconSvg(id, "grid"))
      write(join(dir, `icon-${id}-square.svg`), iconSvg(id, "square"))
      write(join(dir, `tray-${id}.svg`), traySvg(id))
    }
  }
}

main(process.argv.slice(2))
