"use client";

import type { CSSProperties } from "react";
import { AppAsk, AppBubble, AppCaption, AppChatChip, AppFile } from "../app/AppUi";
import { Pal, RESTING } from "../Pal";
import { part, useScene } from "../useScene";
import { Glyph, type GlyphName } from "./Glyph";

function Typing({ on }: { on: boolean }) {
  return (
    <span className={part("typing fade", on)}>
      <i />
      <i />
      <i />
    </span>
  );
}

const BRIEF_BEATS = [1100, 900, 1500, 1500, 3400];

/** The Planner sends the day's brief first, and fills the free hour. */
export function BriefScene() {
  const { ref, step } = useScene<HTMLDivElement>(BRIEF_BEATS);
  const held = step >= 3;
  return (
    <div className="scene brief" ref={ref} aria-hidden="true">
      <Pal name="planner" pose={{ lookX: 0.8, lookY: step >= 2 ? 0.1 : -0.7, tilt: step >= 4 ? 6 : 0, mood: step === 1 || step >= 4 ? "happy" : "awake" }} />
      <div className="brief-day">
        <AppCaption name="Morning brief" time="08:00" />
        <div className="scene-stack brief-say">
          <Typing on={step === 0} />
          <div className={part("beat", step >= 1)}>
            <AppBubble>Morning. Here&apos;s your day.</AppBubble>
          </div>
        </div>
        <div className={part("beat", step >= 2)}>
          <table className="app-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Today</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>10:00</td>
                <td>Product review</td>
              </tr>
              <tr>
                <td>13:30</td>
                <td>Hiring sync</td>
              </tr>
              <tr className={part("slot", held)}>
                <td>16:00</td>
                <td>
                  <span className="scene-stack">
                    <span className={part("fade", !held)}>Free</span>
                    <span className={part("fade", held)}>Focus time, held</span>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className={part("beat", step >= 4)}>
          <AppBubble mine>Perfect, thanks</AppBubble>
        </div>
      </div>
    </div>
  );
}

const CALENDAR_BEATS = [900, 850, 550, 1250, 750, 350, 3400];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CURSOR_AT = ["rest", "day", "day", "day", "save", "save", "away"] as const;

/** Travel's cursor picks a day, types a title and saves the event. */
export function CalendarScene() {
  const { ref, step } = useScene<HTMLDivElement>(CALENDAR_BEATS);
  const open = step >= 2 && step <= 5;
  return (
    <div className="scene calendar" ref={ref} aria-hidden="true">
      <div className="calendar-week">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="calendar-days">
        {Array.from({ length: 28 }, (_, index) => (
          <span className={part("calendar-day", open && (index === 3 || index === 4))} key={index}>
            {index + 1}
          </span>
        ))}
        <span className={part("calendar-event", step >= 6)}>Team offsite</span>
      </div>
      <div className={part("event-editor", open)}>
        <span className={part("typed", step >= 3 && open)} style={{ "--n": 12 } as CSSProperties}>
          Team offsite
        </span>
        <em>4 – 5 March</em>
        <b className={part("press", step === 5)}>Save</b>
      </div>
      <span className={`pointer at-${CURSOR_AT[step]}`}>
        {step === 2 || step === 5 ? <i className="ripple" key={step} /> : null}
        <svg className="pointer-arrow" viewBox="0 0 16 16" width="24" height="24">
          <path d="M2 1l11 7-5 1-2 5z" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
        <Pal name="travel" pose={{ lookX: -0.8, lookY: -0.8, tilt: 0, mood: step >= 6 ? "happy" : "awake" }} />
      </span>
    </div>
  );
}

const REPLAY_BEATS = [700, 850, 850, 850, 850, 900, 650, 260, 260, 260, 260, 3200];
const REPLAY_FROM = 6;
const STATIONS: Array<{ glyph: GlyphName; text: string }> = [
  { glyph: "calendar", text: "Open" },
  { glyph: "pointer", text: "Click" },
  { glyph: "text", text: "Type" },
  { glyph: "invite", text: "Invite" },
];

/** The Developer hops through a task slowly once, then dashes along the path it left. */
export function ReplayScene() {
  const { ref, step } = useScene<HTMLDivElement>(REPLAY_BEATS);
  const repeating = step >= REPLAY_FROM;
  const lastStation = STATIONS.length - 1;
  const station = Math.min(lastStation, Math.max(0, step - 1 - (repeating ? REPLAY_FROM : 0)));
  const finished = step === REPLAY_BEATS.length - 1;
  const hopping = !repeating && step >= 2 && step <= STATIONS.length;

  return (
    <div className={part("scene replay", repeating)} ref={ref} aria-hidden="true">
      <div className="scene-stack replay-title">
        <span className={part("beat", !repeating)}>First time</span>
        <span className={part("beat", repeating)}>Every time after</span>
      </div>
      <div className="replay-ground">
        {STATIONS.slice(1).map((item, index) => (
          <i className={part(repeating && station > index ? "replay-arc solid" : "replay-arc", repeating || station > index)} style={{ "--at": index } as CSSProperties} key={item.text} />
        ))}
        {STATIONS.map((item, index) => (
          <span className={part("replay-station", station >= index && step > 0)} style={{ "--at": index } as CSSProperties} key={item.text}>
            <Glyph name={item.glyph} size={20} />
            {item.text}
          </span>
        ))}
        <span className={hopping ? `replay-pal hop-${step % 2}` : "replay-pal"} style={{ "--at": station } as CSSProperties}>
          <Pal
            name="developer"
            pose={{ lookX: finished ? 0 : 0.8, lookY: repeating ? 0 : 0.4, tilt: repeating && step > REPLAY_FROM && !finished ? 16 : 0, mood: finished ? "happy" : "awake" }}
          />
        </span>
      </div>
    </div>
  );
}

const HANDOFF_BEATS = [600, 1300, 1200, 2300, 1700, 350, 3600];

/** The Planner asks the Researcher, gets a file back, and brings the Writer in once you allow it. */
export function HandoffScene() {
  const { ref, step } = useScene<HTMLDivElement>(HANDOFF_BEATS);
  const asking = step === 4 || step === 5;
  const grouped = step === 6;
  return (
    <div className="scene handoff" ref={ref} aria-hidden="true">
      <Pal name="planner" pose={{ lookX: asking ? 0.4 : 0.9, lookY: asking ? -0.8 : 0, tilt: step === 1 ? 6 : 0, mood: step === 3 || grouped ? "happy" : "awake" }} />
      <Pal name="researcher" pose={{ lookX: step === 2 ? 0.3 : -0.9, lookY: step === 2 ? -0.9 : 0, tilt: step === 3 ? -6 : 0, mood: grouped ? "happy" : "awake" }} blinkDelay={-2} />
      <span className={part("handoff-guest", grouped)}>
        <Pal name="writer" pose={{ ...RESTING, mood: grouped ? "happy" : "awake" }} />
      </span>

      <div className="scene-stack handoff-chat">
        <div className="handoff-talk">
          <div className={part("beat", step >= 1 && step <= 3)}>
            <AppBubble>Venues for March?</AppBubble>
          </div>
          <div className="scene-stack handoff-reply">
            <Typing on={step === 2} />
            <div className={part("beat", step === 3)}>
              <AppBubble>Three fit 30 people.</AppBubble>
              <AppFile kind="sheet" name="offsite-venues.xlsx" detail="Spreadsheet · XLSX · 18 KB" />
            </div>
          </div>
        </div>
        <div className={part("handoff-ask beat", asking)}>
          <AppAsk bot="planner" asker="Planner" title="Start a group chat?" choices={["Allow", "Not now"]} picked={step === 5 ? 0 : undefined} />
        </div>
        <div className={part("handoff-group beat", grouped)}>
          <AppChatChip bots={["planner", "writer", "researcher"]} name="Offsite" />
          <AppBubble>I&apos;ll draft the invite.</AppBubble>
        </div>
      </div>
    </div>
  );
}
