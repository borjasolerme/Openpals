"use client";

import { useState } from "react";
import { HeroChat } from "./HeroChat";
import { COMPUTERS_MS, ComputersView } from "./stage/ComputersView";
import { DAY_MS, DayView } from "./stage/DayView";
import { useTicker } from "./useTicker";

const TABS = [
  { id: "chat", label: "Chat", ms: 8000 },
  { id: "automations", label: "Automations", ms: DAY_MS },
  { id: "computer", label: "Your computer", ms: COMPUTERS_MS },
] as const;

const tabMs = (tick: number) => TABS[tick % TABS.length].ms;

/** The hero stage: three views of the app that play one after another, like a short film. */
export function Stage() {
  const [hovered, setHovered] = useState(false);
  const [tick, setTick] = useTicker(tabMs, !hovered);
  const active = tick % TABS.length;

  return (
    <div className="stage" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="stage-tabs" role="tablist" aria-label="What Openpals does">
        {TABS.map((tab, index) => (
          <button
            type="button"
            role="tab"
            aria-selected={index === active}
            className={index === active ? "stage-tab active" : "stage-tab"}
            onClick={() => setTick(index)}
            key={tab.id}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="stage-view" role="tabpanel" key={active}>
        {active === 0 && <HeroChat />}
        {active === 1 && <DayView />}
        {active === 2 && <ComputersView />}
      </div>
    </div>
  );
}
