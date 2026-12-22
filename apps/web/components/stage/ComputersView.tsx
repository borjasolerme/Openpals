"use client";

import type { CSSProperties } from "react";
import type { MascotName } from "../Mascot";
import { Pal } from "../Pal";
import { part, useScene } from "../useScene";

const BEATS = [1900, 360, 360, 1000, 1700, 2100, 2500];
const LID_CLOSES = 4;
const MOVERS: MascotName[] = ["planner", "inbox", "developer"];
const MESSAGES: Array<{ bot: MascotName; says: string }> = [
  { bot: "developer", says: "All tests pass." },
  { bot: "inbox", says: "Two things need you." },
];

export const COMPUTERS_MS = BEATS.reduce((sum, beat) => sum + beat, 0);

/** The bots hop from the Mac to the server, the Mac closes, and they go on writing to the phone. */
export function ComputersView() {
  const { ref, step } = useScene<HTMLDivElement>(BEATS);
  const closed = step >= LID_CLOSES;
  const message = step - LID_CLOSES - 1;

  return (
    <div className="computers" ref={ref} aria-hidden="true">
      <div className="scene-stack computers-line">
        <p className={part("fade", !closed)}>Close your Mac.</p>
        <p className={part("fade", closed)}>Your bots keep working.</p>
      </div>

      <div className="devices">
        <div className={part("device laptop", closed)}>
          <span className="laptop-lid" />
          <span className="laptop-base" />
          <em>Your Mac</em>
        </div>
        <div className={part("device server", closed)}>
          <i />
          <i />
          <i />
          <em>Your server</em>
        </div>
        <div className="device phone">
          <span className="phone-screen">
            {MESSAGES.map((item, index) => (
              <span className={part("phone-bot", message === index)} key={item.bot}>
                <Pal name={item.bot} pose={{ lookX: 0, lookY: 0, tilt: 0, mood: "happy" }} />
              </span>
            ))}
          </span>
          {MESSAGES.map((item, index) => (
            <span className={part("say", message === index)} key={item.bot}>
              {item.says}
            </span>
          ))}
          <em>Your phone</em>
        </div>

        {MOVERS.map((name, index) => {
          const moved = step >= MOVERS.length - index;
          return (
            <span className={part("computers-pal", moved)} style={{ "--n": index } as CSSProperties} key={name}>
              <Pal
                name={name}
                pose={{
                  lookX: closed ? 0.8 : moved ? -0.7 : 0.6,
                  lookY: moved && !closed ? 0.6 : 0,
                  tilt: 0,
                  mood: MESSAGES[message]?.bot === name ? "happy" : "awake",
                }}
                blinkDelay={-index * 1.3}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}
