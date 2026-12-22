"use client";

import type { CSSProperties } from "react";
import { Mascot } from "../Mascot";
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
  return (
    <div className="card scene brief" ref={ref} aria-hidden="true">
      <div className="scene-head">
        <Mascot name="planner" size={28} />
        <strong>Planner</strong>
        <time>08:00</time>
      </div>
      <div className="scene-stack brief-say">
        <Typing on={step === 0} />
        <p className={part("beat", step >= 1)}>Morning. Here&apos;s your day.</p>
      </div>
      <ul className={part("agenda beat", step >= 2)}>
        <li>
          <time>10:00</time>Product review
        </li>
        <li>
          <time>13:30</time>Hiring sync
        </li>
        <li className={part("agenda-slot", step >= 3)}>
          <time>16:00</time>
          <span className="scene-stack">
            <span className={part("fade", step < 3)}>Free</span>
            <span className={part("fade", step >= 3)}>Focus time, held for you</span>
          </span>
        </li>
      </ul>
      <p className={part("brief-reply beat", step >= 4)}>Perfect, thanks</p>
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
    <div className="card scene browser" ref={ref} aria-hidden="true">
      <div className="browser-bar">
        <i />
        <i />
        <i />
        <span>calendar.google.com</span>
      </div>
      <div className="calendar">
        <div className="calendar-month">March</div>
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
          <svg viewBox="0 0 16 16" width="20" height="20">
            <path d="M2 1l11 7-5 1-2 5z" fill="#0b8fae" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
          <span className="pointer-name">
            <Mascot name="travel" size={16} />
            Travel
          </span>
        </span>
      </div>
    </div>
  );
}

const REPLAY_BEATS = [700, 850, 850, 850, 850, 900, 650, 210, 210, 210, 210, 3200];
const REPLAY_STEPS: Array<{ glyph: GlyphName; text: string }> = [
  { glyph: "calendar", text: "Open Calendar" },
  { glyph: "pointer", text: "Click New event" },
  { glyph: "text", text: "Type the title" },
  { glyph: "invite", text: "Invite the team" },
];
const REPLAY_FROM = 6;

/** A task recorded slowly the first time, then repeated in one quick run. */
export function ReplayScene() {
  const { ref, step } = useScene<HTMLDivElement>(REPLAY_BEATS);
  const repeating = step >= REPLAY_FROM;
  return (
    <div className="card scene replay" ref={ref} aria-hidden="true">
      <div className="scene-head">
        <Mascot name="developer" size={28} />
        <strong>Plan the offsite</strong>
        <span className="scene-stack replay-mode">
          <span className={part("fade recording", !repeating)}>Recording</span>
          <span className={part("fade repeating", repeating)}>Repeating, no AI</span>
        </span>
      </div>
      <ol>
        {REPLAY_STEPS.map((item, index) => {
          const recorded = step > index;
          const done = repeating ? step > REPLAY_FROM + index : recorded;
          const current = !repeating && step === index + 1;
          return (
            <li className={part(current ? "beat current" : "beat", recorded)} key={item.text}>
              <Glyph name={item.glyph} />
              {item.text}
              <span className={part("tick", done)}>
                <Glyph name="check" size={12} />
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const HANDOFF_BEATS = [600, 1000, 1200, 1700, 1500, 320, 3400];

/** The Planner asks the Researcher, gets a file back, and starts a group once you allow it. */
export function HandoffScene() {
  const { ref, step } = useScene<HTMLDivElement>(HANDOFF_BEATS);
  return (
    <div className="card scene handoff" ref={ref} aria-hidden="true">
      <div className={part("handoff-msg beat", step >= 1)}>
        <Mascot name="planner" size={30} />
        <p>
          <strong>Planner</strong>
          Researcher, venues for March?
        </p>
      </div>
      <div className={part("handoff-msg beat", step >= 2)}>
        <Mascot name="researcher" size={30} />
        <div className="scene-stack">
          <Typing on={step === 2} />
          <p className={part("beat", step >= 3)}>
            <strong>Researcher</strong>
            Three fit 30 people.
            <span className="handoff-file">
              <Glyph name="sheet" />
              offsite-venues.xlsx
            </span>
          </p>
        </div>
      </div>
      <div className={part("scene-stack handoff-ask beat", step >= 4)}>
        <div className={part("fade", step < 6)}>
          <span>Start a group?</span>
          <b className={part("press", step === 5)}>Allow</b>
          <i>Not now</i>
        </div>
        <div className={part("fade", step >= 6)}>
          <span className="faces">
            <Mascot name="planner" size={24} />
            <Mascot name="researcher" size={24} />
          </span>
          <span>Offsite group</span>
          <span className="tick on">
            <Glyph name="check" size={12} />
          </span>
        </div>
      </div>
    </div>
  );
}
