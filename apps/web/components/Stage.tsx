"use client";

import { useState } from "react";
import { ActivityFeed } from "./ActivityFeed";
import { AUTOMATIONS } from "./data";
import { HeroChat } from "./HeroChat";
import { Mascot } from "./Mascot";
import { useTicker } from "./useTicker";

const TABS = [
  { id: "chat", label: "Chat" },
  { id: "automations", label: "Automations" },
  { id: "computer", label: "Your computer" },
] as const;

const TAB_MS = 8000;

/** The hero stage: three views of the app that play one after another, like a short film. */
export function Stage() {
  const [hovered, setHovered] = useState(false);
  const [tick, setTick] = useTicker(TAB_MS, !hovered);
  const active = tick % TABS.length;

  return (
    <div className="stage" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="stage-glow" aria-hidden="true" />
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
            {index === active && (
              <span className={hovered ? "stage-progress paused" : "stage-progress"} key={tick} aria-hidden="true" />
            )}
          </button>
        ))}
      </div>

      <div className="stage-view" role="tabpanel" key={active}>
        {active === 0 && <HeroChat />}
        {active === 1 && <AutomationsView />}
        {active === 2 && <ComputerView />}
      </div>
    </div>
  );
}

function AutomationsView() {
  return (
    <div className="view-automations">
      <div className="card auto-list">
        <div className="card-head">Automations</div>
        {AUTOMATIONS.map((item, index) => (
          <div className="auto-row" style={{ animationDelay: `${index * 0.12}s` }} key={item.title}>
            <Mascot name={item.bot} size={32} />
            <div>
              <strong>{item.title}</strong>
              <span>{item.when}</span>
            </div>
            <span className="toggle flip" style={{ animationDelay: `${0.6 + index * 0.35}s` }} aria-hidden="true" />
          </div>
        ))}
      </div>
      <div className="card feed-card">
        <div className="card-head">
          <span className="live-dot" aria-hidden="true" />
          Just now
        </div>
        <ActivityFeed />
      </div>
    </div>
  );
}

function ComputerView() {
  return (
    <div className="view-computer">
      <div className="node node-brain">
        <Mascot name="planner" size={44} />
        <strong>The brain</strong>
        <span>Memory, chats and routines</span>
        <div className="choices">
          <span>This Mac</span>
          <span>Your server</span>
          <span>A Mac at home</span>
        </div>
      </div>
      <div className="wires" aria-hidden="true">
        <i />
        <i />
        <b />
        <b />
      </div>
      <div className="node-row">
        <div className="node">
          <strong>Your server</strong>
          <span>Commands and a browser</span>
        </div>
        <div className="node">
          <strong>A computer of yours</strong>
          <span>Its apps and files</span>
        </div>
      </div>
    </div>
  );
}
