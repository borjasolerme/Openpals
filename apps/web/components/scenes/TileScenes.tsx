"use client";

import type { CSSProperties } from "react";
import { Logo } from "../Logo";
import { Mascot, type MascotName } from "../Mascot";
import { Pal, RESTING } from "../Pal";
import { part, useScene } from "../useScene";

const MODEL_BEATS = [2200, 2200, 2200];
const MODELS: Array<{ logo: string; name: string; tint: string; bot: MascotName }> = [
  { logo: "Claude Code", name: "Claude Sonnet 5", tint: "#d97757", bot: "writer" },
  { logo: "Codex", name: "Codex", tint: "#111111", bot: "developer" },
  { logo: "Gemini", name: "Gemini", tint: "#3a6df0", bot: "researcher" },
];

/** The highlight moves down the model list, with a different bot on each model. */
export function ModelScene() {
  const { ref, step } = useScene<HTMLDivElement>(MODEL_BEATS, 0);
  return (
    <div className="picker" ref={ref} aria-hidden="true" style={{ "--row": step } as CSSProperties}>
      <span className="picker-highlight">
        {MODELS.map((model, index) => (
          <span className={part("picker-bot", index === step)} key={model.bot}>
            <Mascot name={model.bot} size={26} />
          </span>
        ))}
      </span>
      {MODELS.map((model, index) => (
        <span className={part("picker-row", index === step)} style={{ "--tint": model.tint } as CSSProperties} key={model.name}>
          <Logo name={model.logo} size={16} />
          {model.name}
        </span>
      ))}
    </div>
  );
}

const MOVE_BEATS = [80, 900, 650, 650, 3000, 400];
const MOVE_REST = 4;
const MOVERS: MascotName[] = ["planner", "writer", "inbox"];

/** Three sleeping grey bots hop across one by one, and wake up in colour on the other side. */
export function MoveScene() {
  const { ref, step } = useScene<HTMLDivElement>(MOVE_BEATS, MOVE_REST);
  const visible = step > 0 && step < MOVE_BEATS.length - 1;
  return (
    <div className={part("mover", visible)} ref={ref} aria-hidden="true">
      {MOVERS.map((name, index) => {
        const moved = step >= MOVERS.length + 1 - index;
        return (
          <span className={part("mover-bot", moved)} style={{ "--at": index } as CSSProperties} key={name}>
            <Pal name={name} pose={{ ...RESTING, mood: moved ? "happy" : "asleep" }} />
          </span>
        );
      })}
    </div>
  );
}

const ACCESS_BEATS = [1400, 1000, 1000, 3200];
const ACCESS: Array<{ app: string; logo: string; tint: string; has: MascotName; gets: MascotName; at: number }> = [
  { app: "Gmail", logo: "Gmail", tint: "#ea4335", has: "inbox", gets: "writer", at: 1 },
  { app: "GitHub", logo: "GitHub", tint: "#111111", has: "developer", gets: "researcher", at: 3 },
  { app: "Calendar", logo: "Google Calendar", tint: "#4285f4", has: "planner", gets: "travel", at: 2 },
];

/** Each app starts with one bot and is given to a second. */
export function AccessScene() {
  const { ref, step } = useScene<HTMLDivElement>(ACCESS_BEATS);
  return (
    <div className="picker" ref={ref} aria-hidden="true">
      {ACCESS.map((row) => (
        <span className="picker-row on" style={{ "--tint": row.tint } as CSSProperties} key={row.app}>
          <Logo name={row.logo} size={16} />
          {row.app}
          <span className="faces">
            <Mascot name={row.has} size={26} />
            <span className={part("granted", step >= row.at)}>
              <Mascot name={row.gets} size={26} />
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}
