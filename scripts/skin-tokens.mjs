// The skins of src/styles.css as the browser computes them: each token with the colour scale of src/palette.css and the
// inherited defaults under it, its var() and color-mix() worked out.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const src = join(dirname(fileURLToPath(import.meta.url)), "../src");
export const css = readFileSync(join(src, "styles.css"), "utf8");
const palettes = [...readFileSync(join(src, "palette.css"), "utf8").matchAll(/^([^{}/*]*\[data-skin=[^{}]*)\{([^}]*)\}/gm)]
  .map(([, selector, body]) => ({ skins: [...selector.matchAll(/data-skin="([a-z-]+)"/g)].map(([, id]) => id), tokens: declarations(body) }));

/** The colour scale a skin draws from: the dark or the light one. */
function paletteOf(id) {
  const palette = palettes.find((each) => each.skins.includes(id));
  if (!palette) throw new Error(`src/palette.css gives no colour scale to the skin "${id}"`);
  return palette.tokens;
}

export function declarations(body) {
  const tokens = {};
  for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens[name] = value.trim();
  }
  return tokens;
}

/** The `@theme` defaults plus the bare `:root` block: a skin that does not
 * redefine one of these still ships it, so it is measured. */
function parseBase(source) {
  const base = {};
  for (const [, body] of source.matchAll(/^(?:@theme|:root(?:,\s*\[data-skin\])?)\s*\{([^}]*)\}/gm)) {
    Object.assign(base, declarations(body));
  }
  return base;
}

/** What a rule for several skins at once, `:is([data-skin="x"], [data-skin="y"]) { … }`, gives this one. */
function sharedTokens(source, id) {
  return Object.assign({}, ...[...source.matchAll(/^:is\((\[data-skin=[^{}]*)\)\s*\{([^}]*)\}/gm)]
    .filter(([, selector]) => selector.includes(`"${id}"`))
    .map(([, , body]) => declarations(body)));
}

/** Every `[data-skin="x"] { … }` block, as id → {token: value}, over the
 * inherited base so a skin is measured as it actually renders. */
export function parseSkins(source) {
  const { desktop, phone } = splitPhone(source);
  const base = parseBase(desktop);
  const skins = new Map();
  for (const [, id, body] of desktop.matchAll(/\[data-skin="([a-z-]+)"\]\s*\{([^}]*)\}/g)) {
    skins.set(id, { ...base, ...paletteOf(id), ...sharedTokens(desktop, id), ...declarations(body) });
  }
  // The phone block re-declares some tokens of a skin under a width query, so
  // that skin is measured twice: as it renders on desktop and as "<id> (phone)".
  for (const [, id, body] of phone.matchAll(/\[data-skin="([a-z-]+)"\]\)?\s*\{([^}]*)\}/g)) {
    skins.set(`${id} (phone)`, { ...skins.get(id), ...declarations(body) });
  }
  return skins;
}

/** The `@media (max-width: 767.98px) { … }` block that re-declares skin tokens,
 * cut out of the source so its skin selectors are not mistaken for a second
 * definition of the skin. Other blocks under the same query hold layout only. */
function splitPhone(source) {
  for (const { index: start } of source.matchAll(/@media \(max-width: 767\.98px\)\s*\{/g)) {
    let depth = 0;
    let end = source.indexOf("{", start);
    for (let i = end; i < source.length; i++) {
      if (source[i] === "{") depth++;
      else if (source[i] === "}" && --depth === 0) {
        end = i + 1;
        break;
      }
    }
    const phone = source.slice(start, end);
    if (phone.includes("[data-skin=")) return { desktop: source.slice(0, start) + source.slice(end), phone };
  }
  return { desktop: source, phone: "" };
}

function parseHex(value) {
  const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!match) return null;
  const h = match[1];
  const full = h.length <= 4 ? Array.from(h, (c) => c + c).join("") : h;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
    a: full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1,
  };
}

const NAMED = { black: "#000000", white: "#ffffff" };

/** A token's value with every var() replaced by the token it names, as the skin renders it. */
export function resolve(value, tokens, depth = 0) {
  if (depth > 8) return value;
  return value.replace(/var\((--[\w-]+)(?:,\s*([^()]+))?\)/g, (_, name, fallback) => resolve(tokens[name] ?? fallback ?? "", tokens, depth + 1));
}

const linear = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const gamma = (v) => Math.max(0, Math.min(255, Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))));
function toOklab({ r, g, b }) {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return { r: gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), g: gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s), a: 1 };
}

// A mix may hold mixes, two levels deep.
const FLAT = String.raw`[^,()]+?`;
const NESTED = String.raw`(?:${FLAT}|color-mix\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))`;
const MIX = new RegExp(String.raw`^color-mix\(\s*in (?:oklab|srgb)\s*,\s*(${NESTED})(?:\s+([\d.]+)%)?\s*,\s*(${NESTED})(?:\s+([\d.]+)%)?\s*\)$`, "i");

/** An opaque or translucent hex, a named colour, or color-mix() of two of them in oklab or srgb, as CSS mixes it. */
export function parseColor(value) {
  const text = value.trim();
  const named = NAMED[text.toLowerCase()];
  if (named) return parseHex(named);
  const mix = MIX.exec(text);
  if (!mix) return parseHex(text);
  const first = parseColor(mix[1]);
  const p2 = mix[4] !== undefined ? Number(mix[4]) / 100 : mix[2] !== undefined ? 1 - Number(mix[2]) / 100 : 0.5;
  if (first && mix[3] === "transparent") return { ...first, a: first.a * (1 - p2) };
  const second = parseColor(mix[3]);
  if (!first || !second || first.a !== 1 || second.a !== 1) return null;
  if (/^color-mix\(\s*in srgb/i.test(text)) return flatten({ ...first, a: 1 - p2 }, second);
  const [a, b] = [toOklab(first), toOklab(second)];
  return fromOklab(a.map((value, i) => value * (1 - p2) + b[i] * p2));
}

/** Foreground alpha composited over an opaque background. */
function flatten(fg, bg) {
  if (fg.a === 1) return fg;
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  };
}

function luminance({ r, g, b }) {
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(fgValue, bgValue) {
  const bg = parseColor(bgValue);
  const parsedFg = parseColor(fgValue);
  if (!parsedFg || !bg || bg.a !== 1) return null;
  const fg = flatten(parsedFg, bg);
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const hex = ({ r, g, b, a }) => `#${[r, g, b, ...(a === 1 ? [] : [a * 255])].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;

/** A skin's tokens, every colour as the hex the browser paints. */
export function skinTokens(id) {
  const tokens = parseSkins(css).get(id);
  return Object.fromEntries(Object.entries(tokens).map(([name, value]) => {
    const color = parseColor(resolve(value, tokens));
    return [name, color ? hex(color) : value];
  }));
}
