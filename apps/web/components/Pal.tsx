import type { CSSProperties } from "react";
import type { MascotName } from "./Mascot";

/** Each body's frame, and where its face sits, copied from its file in public/mascots. */
const BODIES: Record<MascotName, { viewBox: string; face: [number, number] }> = {
  planner: { viewBox: "4.935 4.637 218.671 209.595", face: [114.27, 118.84] },
  researcher: { viewBox: "-2.857 18.854 234.256 190.833", face: [114.27, 114.27] },
  writer: { viewBox: "13.873 13.873 209.524 209.524", face: [127.98, 127.98] },
  developer: { viewBox: "-2.509 0.021 233.559 228.498", face: [114.27, 99.7] },
  inbox: { viewBox: "18.854 18.854 190.833 190.833", face: [114.27, 114.27] },
  travel: { viewBox: "15.025 15.025 198.5 198.496", face: [109.02, 118.37] },
  designer: { viewBox: "9.381 17.514 209.778 168.613", face: [114.27, 102.29] },
  sun: { viewBox: "12.1 12.1 204.342 204.342", face: [114.27, 114.27] },
  saucer: { viewBox: "-2.857 -1.715 234.256 197.689", face: [114.27, 93.7] },
  asteroid: { viewBox: "8.697 21.113 211.195 181.974", face: [114.26, 114.47] },
};

const EYES = [
  [91, 128],
  [149, 117],
] as const;

export type Pose = { lookX: number; lookY: number; tilt: number; mood: "awake" | "happy" | "asleep" };

export const RESTING: Pose = { lookX: 0, lookY: 0, tilt: 0, mood: "awake" };

/** A mascot with a live face: it can look around (-1 to 1 on each axis), lean, blink, smile and sleep. */
export function Pal({ name, pose = RESTING, blinkDelay = 0 }: { name: MascotName; pose?: Pose; blinkDelay?: number }) {
  const { viewBox, face } = BODIES[name];
  const style = {
    "--look-x": pose.lookX,
    "--look-y": pose.lookY,
    "--tilt": `${pose.tilt}deg`,
    "--blink": `${blinkDelay}s`,
  } as CSSProperties;
  return (
    <svg className={`pal ${pose.mood}`} viewBox={viewBox} preserveAspectRatio="xMidYMax meet" style={style} aria-hidden="true">
      <use href={`/mascots/${name}.svg#body`} />
      <g transform={`translate(${face[0]} ${face[1]}) scale(0.68) translate(-120 -122.5)`}>
        <g className="pal-face">
          {EYES.map(([x, y]) => (
            <g transform={`translate(${x} ${y})`} key={x}>
              <rect className="pal-eye" x="-14" y="-33" width="28" height="66" rx="14" />
              <path className="pal-smile" d="M-20 9C-17 -16 17 -16 20 9" />
            </g>
          ))}
          <path className="pal-mouth" d="M112 175Q130 180 146 169" />
        </g>
      </g>
    </svg>
  );
}
