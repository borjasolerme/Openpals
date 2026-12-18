"use client";

import { useState, type CSSProperties } from "react";
import { BOTS } from "./data";
import { Mascot } from "./Mascot";
import { useTicker } from "./useTicker";

/** Every bot on its own grainy orb, turning by itself; click a name or an arrow to pick one. */
export function BotCarousel() {
  const [hovered, setHovered] = useState(false);
  const [tick, setTick] = useTicker(2600, !hovered);
  const count = BOTS.length;
  const active = ((tick % count) + count) % count;
  const go = (index: number) => setTick(index);

  return (
    <div className="carousel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="carousel-track">
        {BOTS.map((bot, index) => {
          let offset = index - active;
          if (offset > count / 2) offset -= count;
          if (offset < -count / 2) offset += count;
          const style = { "--bot": bot.color, "--offset": offset, "--abs": Math.abs(offset) } as CSSProperties;
          return (
            <button
              type="button"
              className={offset === 0 ? "orb-slot center" : "orb-slot"}
              style={style}
              onClick={() => go(index)}
              aria-label={bot.name}
              aria-hidden={Math.abs(offset) > 2}
              tabIndex={Math.abs(offset) > 2 ? -1 : 0}
              key={bot.id}
            >
              {offset === 0 && (
                <span className="orb-bubble" key={tick}>
                  {bot.says}
                </span>
              )}
              <span className="orb">
                <Mascot name={bot.id} size={120} />
              </span>
              <span className="orb-name">{bot.name}</span>
              <span className="orb-job">{bot.job}</span>
            </button>
          );
        })}
      </div>
      <div className="carousel-controls">
        <button type="button" className="arrow" onClick={() => go(tick - 1)} aria-label="Previous bot">
          ‹
        </button>
        <div className="chips">
          {BOTS.map((bot, index) => (
            <button
              type="button"
              className={index === active ? "chip active" : "chip"}
              style={{ "--bot": bot.color } as CSSProperties}
              onClick={() => go(index)}
              key={bot.id}
            >
              <i aria-hidden="true" />
              {bot.name}
            </button>
          ))}
        </div>
        <button type="button" className="arrow" onClick={() => go(tick + 1)} aria-label="Next bot">
          ›
        </button>
      </div>
    </div>
  );
}
