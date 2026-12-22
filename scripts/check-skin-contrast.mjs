#!/usr/bin/env node
// Measures every text/surface pair of the skins, parsed from the CSS itself.
// Run it after touching a palette:
//
//   pnpm check:contrast
import { contrast, css, declarations, parseSkins, resolve } from "./skin-tokens.mjs";

// Pairs taken from what the components render.
// The frame carries the sidebar's names, previews and times in a framed window.
const SURFACES = ["--color-app", "--color-panel", "--color-frame", "--color-raised", "--color-raised-hover", "--color-card", "--color-inset", "--color-composer", "--color-menu"];
const DANGER_SURFACES = ["--color-app", "--color-panel", "--color-card", "--color-menu"];
const dangerFill = (percent, surface) => `color-mix(in srgb, var(--color-danger) ${percent}%, var(${surface}))`;
const PAIRS = [
  ...SURFACES.map((s) => ["--color-ink", s, 4.5]),
  ...SURFACES.map((s) => ["--color-ink-secondary", s, 4.5]),
  // Quiet text is body-size, so it is held to the same 4.5:1.
  ...SURFACES.map((s) => ["--color-ink-tertiary", s, 4.5]),
  ["--color-bubble-user-ink", "--color-bubble-user", 4.5],
  ["--color-accent-ink", "--color-accent", 4.5],
  ["--color-danger-ink", "--color-danger", 4.5],
  ["--color-success-ink", "--color-success", 4.5],
  ["--color-primary-ink", "--color-primary", 4.5],
  ["--color-primary-ink", "--color-primary-hover", 4.5],
  // A danger button's red words on a tint of that red.
  ...DANGER_SURFACES.flatMap((s) => [["--color-danger-text", dangerFill(9, s), 4.5], ["--color-danger-text", dangerFill(16, s), 4.5]]),
  ["--color-accent-text", "--color-app", 4.5],
  ["--color-accent-text", "--color-panel", 4.5],
  ["--color-accent-text", "--color-card", 4.5],
  ["--color-danger", "--color-card", 4.5],
  ["--color-success", "--color-card", 4.5],
  ["--color-warning", "--color-card", 4.5],
  // borders and dots are UI components, not text — AA asks 3:1 of them
  ["--color-hairline", "--color-app", 1.5],
  ["--color-accent", "--color-app", 3],
  ["--color-scrollbar", "--color-app", 1.5],
  // The focus ring sits outside the control (outline-offset: 1px), on whatever
  // surface is behind it. WCAG 1.4.11 asks 3:1 of a non-text indicator.
  ["--color-focus", "--color-app", 3],
  ["--color-focus", "--color-panel", 3],
  ["--color-focus", "--color-card", 3],
  // A focused text field paints its border in the ring colour, so the ring
  // must also clear the field fills.
  ["--color-focus", "--color-inset", 3],
  ["--color-focus", "--color-raised", 3],
  ["--color-focus", "--color-control", 3],
  // Surface against surface: two surfaces with one value hide everything painted
  // on one over the other. A surface only has to be seen, so the bar is a
  // just-perceptible step, not a WCAG ratio. `control` can land on any surface.
  ["--color-control", "--color-card", 1.06],
  ["--color-control", "--color-panel", 1.06],
  ["--color-control", "--color-app", 1.04],
  ["--color-control", "--color-inset", 1.04],
  ["--color-control", "--color-raised-hover", 1.04],
  ["--color-raised-hover", "--color-card", 1.04],
  ["--color-inset", "--color-card", 1.04],
  ["--color-card", "--color-app", 1.04],
  ["--color-panel", "--color-app", 1.03],
  // The app's card is told from the frame round it.
  ["--color-frame", "--color-app", 1.05],
];

// Under prefers-contrast: more every skin takes the overrides of that block's
// `:root, [data-skin]` rule, and is measured again as "<id> (more contrast)":
// quiet text then clears AAA (7:1) and lines clear the 3:1 asked of UI parts.
const MORE_CONTRAST = " (more contrast)";
const MORE_CONTRAST_PAIRS = [
  ...SURFACES.map((s) => ["--color-ink-secondary", s, 7]),
  ...SURFACES.map((s) => ["--color-ink-tertiary", s, 7]),
  ...["--color-app", "--color-panel", "--color-card", "--color-menu"].map((s) => ["--color-hairline", s, 3]),
  ["--color-edge", "--color-app", 3],
  ["--color-edge", "--color-panel", 3],
];

function moreContrastOverrides(source) {
  const start = source.indexOf("@media (prefers-contrast: more) {");
  const body = start < 0 ? null : /:root,\s*\[data-skin\]\s*\{([^}]*)\}/.exec(source.slice(start))?.[1];
  if (!body) throw new Error("styles.css has no @media (prefers-contrast: more) { :root, [data-skin] { … } } block");
  return declarations(body);
}

const skins = parseSkins(css);
const moreContrast = moreContrastOverrides(css);
for (const [id, tokens] of new Map(skins)) skins.set(`${id}${MORE_CONTRAST}`, { ...tokens, ...moreContrast });
// Midnight faithfully keeps two upstream contrast gaps. They may improve, but
// must not get worse; every other below-target pair is a regression.
const BASELINE_FLOORS = new Map([
  ["midnight|--color-accent-ink|--color-accent", 3.65],
  ["midnight|--color-danger-ink|--color-danger", 3.10],
]);
const BASELINE_DRIFT = 0.01;

let failed = false;
for (const [id, tokens] of skins) {
  const problems = [];
  const missing = [];
  const unmeasurable = [];
  let measured = 0;
  for (const [fg, bg, min] of id.endsWith(MORE_CONTRAST) ? [...PAIRS, ...MORE_CONTRAST_PAIRS] : PAIRS) {
    // A pair we cannot measure is reported, never skipped.
    const [fgValue, bgValue] = [fg, bg].map((color) => (color.startsWith("--") ? tokens[color] : color));
    if (!fgValue || !bgValue) {
      missing.push(!fgValue ? fg : bg);
      continue;
    }
    const ratio = contrast(resolve(fgValue, tokens), resolve(bgValue, tokens));
    if (ratio === null) {
      unmeasurable.push({ fg, bg, fgValue, bgValue });
      continue;
    }
    measured++;
    if (ratio < min) problems.push({ fg, bg, ratio, min });
  }
  let skinFailed = missing.length > 0 || unmeasurable.length > 0;
  if (missing.length) {
    console.log(`✗ ${id} — undefined token(s): ${[...new Set(missing)].join(", ")}`);
  }
  for (const { fg, bg, fgValue, bgValue } of unmeasurable) {
    console.log(`✗ ${id} — cannot measure ${fg} on ${bg} (${fgValue} on ${bgValue})`);
  }
  if (problems.length === 0) {
    if (!skinFailed) console.log(`✓ ${id} — ${measured} pairs, none below target`);
    if (skinFailed) failed = true;
    continue;
  }
  for (const { fg, bg, ratio } of problems) {
    const floor = BASELINE_FLOORS.get(`${id.replace(/ \(phone\)| \(more contrast\)/g, "")}|${fg}|${bg}`);
    if (floor === undefined || ratio < floor - BASELINE_DRIFT) skinFailed = true;
  }
  console.log(`${skinFailed ? "✗" : "~"} ${id}${skinFailed ? "" : " (known upstream gaps)"}`);
  for (const { fg, bg, ratio, min } of problems) {
    const floor = BASELINE_FLOORS.get(`${id.replace(/ \(phone\)| \(more contrast\)/g, "")}|${fg}|${bg}`);
    const baseline = floor === undefined ? "" : `; baseline ${floor.toFixed(2)}:1`;
    console.log(`    ${fg} on ${bg}: ${ratio.toFixed(2)}:1 (needs ${min}:1${baseline})`);
  }
  if (skinFailed) failed = true;
}

// The inverted bubbles (Daylight's ink-black, Pop's ink) have
// their own inherited context: the editor, labels, quotes and file chips
// explicitly use these tokens, not parent color.
for (const skinId of ["daylight", "pop"]) {
  const scope = css.match(new RegExp(`@scope \\(\\[data-skin="${skinId}"\\]\\) to \\(\\[data-skin\\]\\)\\s*\\{\\s*\\.bg-bubble-user\\s*\\{([^}]*)\\}`))?.[1];
  if (!scope) {
    failed = true;
    console.log(`✗ ${skinId} bubble — no @scope block for the inverted bubble`);
    continue;
  }
  const bubble = { ...skins.get(skinId), ...declarations(scope) };
  let bubbleFailed = false;
  for (const [fg, bg] of [
    ["--color-ink", "--color-bubble-user"],
    ["--color-ink-secondary", "--color-bubble-user"],
    ["--color-ink", "--color-raised"],
    ["--color-ink-secondary", "--color-raised-hover"],
    ["--color-ink-secondary", "--color-inset"],
    ["--color-ink-tertiary", "--color-bubble-user"],
    ["--color-ink-tertiary", "--color-raised-hover"],
    ["--color-ink-tertiary", "--color-inset"],
    ["--color-accent", "--color-inset"],
    ["--color-accent-text", "--color-bubble-user"],
    ["--color-ink", "--color-control"],
    ["--color-accent-ink", "--color-accent"],
    ["--color-danger-ink", "--color-danger"],
    ["--color-success-ink", "--color-success"],
  ]) {
    const ratio = contrast(resolve(bubble[fg] ?? "", bubble), resolve(bubble[bg] ?? "", bubble));
    if (ratio === null || ratio < 4.5) {
      failed = true;
      bubbleFailed = true;
      console.log(`✗ ${skinId} bubble — ${fg} on ${bg}: ${ratio?.toFixed(2) ?? "unmeasurable"}:1 (needs 4.5:1)`);
    }
  }
  if (!bubbleFailed) console.log(`✓ ${skinId} bubble — editor, controls and paired fills above 4.5:1`);
}

process.exit(failed ? 1 : 0);
