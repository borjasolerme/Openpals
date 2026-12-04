import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { CursorAvatar } from "./CursorAvatar";
import { FACE_BOX } from "./cursor-face-data";
import { MOTION, POSE_BLEED, VIEW_SPAN, bodyTransform } from "./mascot-motion";
import { MASCOT_BODIES, MASCOT_BODY_IDS } from "../../shared/mascot-bodies";
import { flatten } from "../../scripts/mascot-bodies/geometry.ts";

type Matrix = [number, number, number, number, number, number];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

function parse(transform: string): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [, op, args] of transform.matchAll(/(translate|scale|rotate)\(([^)]*)\)/g)) {
    const v = args.trim().split(/[\s,]+/).map(Number);
    if (op === "translate") m = multiply(m, [1, 0, 0, 1, v[0], v[1] ?? 0]);
    else if (op === "scale") m = multiply(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else {
      const a = (v[0] * Math.PI) / 180;
      const [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
      m = multiply(multiply(multiply(m, [1, 0, 0, 1, cx, cy]), [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

/** The body's whole outline, every part included, in face-box units, as the avatar draws it at rest. */
function restOutline(id: (typeof MASCOT_BODY_IDS)[number]): Array<[number, number]> {
  const body = MASCOT_BODIES[id];
  const d = /d="([^"]+)"/.exec(body.clip)![1];
  const fit = parse(body.fit);
  return flatten(d).flat().map(([x, y]) => [fit[0] * x + fit[2] * y + fit[4], fit[1] * x + fit[3] * y + fit[5]]);
}

/** Every pose a state's motion reaches in its first eight seconds, sampled finer than any of its periods. */
function* poses(state: keyof typeof MOTION): Generator<Matrix> {
  for (let elapsed = 0; elapsed <= 8000; elapsed += 5) yield parse(bodyTransform(MOTION[state], elapsed, 1));
}

describe("mascot poses", () => {
  const min = -15 - POSE_BLEED * VIEW_SPAN;
  const max = FACE_BOX + 15 + POSE_BLEED * VIEW_SPAN;

  it("keeps every form inside the drawing area plus its bleed at the extreme of every motion", () => {
    const escapes: string[] = [];
    for (const id of MASCOT_BODY_IDS) {
      const outline = restOutline(id);
      for (const state of Object.keys(MOTION) as Array<keyof typeof MOTION>) {
        for (const m of poses(state)) {
          const out = outline.find(([x, y]) => {
            const px = m[0] * x + m[2] * y + m[4];
            const py = m[1] * x + m[3] * y + m[5];
            return px < min || px > max || py < min || py > max;
          });
          if (out) {
            escapes.push(`${id} ${state}`);
            break;
          }
        }
      }
    }
    expect(escapes).toEqual([]);
  });

  it("lets a pose bleed past the box rather than clipping it", () => {
    expect(POSE_BLEED).toBeGreaterThan(0);
    const markup = renderToStaticMarkup(createElement(CursorAvatar, { size: 24, paused: true }));
    expect(markup).toMatch(/<svg[^>]*style="[^"]*overflow:visible/);
  });
});
