"use client";

import { useRef, type CSSProperties } from "react";
import { Logo } from "../Logo";
import type { MascotName } from "../Mascot";
import { Pal, RESTING } from "../Pal";
import { usePlaying } from "../usePlaying";
import { part } from "../useScene";
import { useTicker } from "../useTicker";

const RIDERS: Array<{ bot: MascotName; ai: string; tint: string }> = [
  { bot: "writer", ai: "Claude Code", tint: "#d97757" },
  { bot: "developer", ai: "Codex", tint: "#111111" },
  { bot: "researcher", ai: "Gemini", tint: "#3a6df0" },
  { bot: "designer", ai: "Cursor", tint: "#6b6b6b" },
  { bot: "sun", ai: "OpenCode", tint: "#111111" },
  { bot: "inbox", ai: "GitHub Copilot", tint: "#111111" },
];
const TURN_MS = 2000;

/** A wheel that turns one bot at a time to the top. Each bot rides above the logo of the AI it runs on. */
export function ModelScene() {
  const ref = useRef<HTMLDivElement>(null);
  const [turn] = useTicker(TURN_MS, usePlaying(ref));
  const top = turn % RIDERS.length;
  return (
    <div className="wheel" ref={ref} aria-hidden="true">
      <div className="scene-stack wheel-name">
        {RIDERS.map((rider, index) => (
          <strong className={part("fade", index === top)} key={rider.ai}>
            {rider.ai}
          </strong>
        ))}
      </div>
      <div className="wheel-disc" style={{ "--turn": turn } as CSSProperties}>
        {RIDERS.map((rider, index) => (
          <span className={part("wheel-rider", index === top)} style={{ "--at": index, "--tint": rider.tint } as CSSProperties} key={rider.bot}>
            <Pal name={rider.bot} pose={{ ...RESTING, mood: index === top ? "happy" : "awake" }} blinkDelay={-index * 1.3} />
            <Logo name={rider.ai} size={34} />
          </span>
        ))}
      </div>
    </div>
  );
}
