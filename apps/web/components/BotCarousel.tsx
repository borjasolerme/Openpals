"use client";

import { useState, type CSSProperties } from "react";
import { BOTS } from "./data";
import { Pal } from "./Pal";
import { useTicker } from "./useTicker";

/** The team in a ring that turns by itself, all watching the bot in the middle; click one to bring it there. */
export function BotCarousel() {
  const [hovered, setHovered] = useState(false);
  const [tick, setTick] = useTicker(2600, !hovered);
  const count = BOTS.length;
  const active = ((tick % count) + count) % count;

  return (
    <div className="carousel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="carousel-track">
        {BOTS.map((bot, index) => {
          let offset = index - active;
          if (offset > count / 2) offset -= count;
          if (offset < -count / 2) offset += count;
          const style = { "--offset": offset, "--abs": Math.abs(offset) } as CSSProperties;
          return (
            <button
              type="button"
              className={offset === 0 ? "team-slot center" : "team-slot"}
              style={style}
              onClick={() => setTick(index)}
              aria-label={bot.name}
              aria-hidden={Math.abs(offset) > 2}
              tabIndex={Math.abs(offset) > 2 ? -1 : 0}
              key={bot.id}
            >
              {offset === 0 && (
                <span className="team-bubble" key={tick}>
                  {bot.says}
                </span>
              )}
              <Pal
                name={bot.id}
                pose={{ lookX: -Math.sign(offset), lookY: 0, tilt: -Math.sign(offset) * 6, mood: offset === 0 ? "happy" : "awake" }}
                blinkDelay={-index * 1.3}
              />
              <span className="team-name">{bot.name}</span>
              <span className="team-job">{bot.job}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
