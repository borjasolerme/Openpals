"use client";

import { AppBubble } from "../app/AppUi";
import { Mascot, type MascotName } from "../Mascot";
import { Pal } from "../Pal";
import { part, useScene } from "../useScene";

const BOTS: Array<{ bot: MascotName; name: string; preview: string }> = [
  { bot: "planner", name: "Planner", preview: "Approved. Maya knows." },
  { bot: "writer", name: "Writer", preview: "Here's a first draft." },
  { bot: "inbox", name: "Inbox", preview: "Two things need you." },
  { bot: "developer", name: "Developer", preview: "Fixed. Tests pass." },
  { bot: "travel", name: "Travel", preview: "The 08:05 gets you there." },
];

const TALK: Array<{ mine?: boolean; text: string; at: number }> = [
  { text: "Maya needs a yes on the Q4 budget.", at: 0 },
  { mine: true, text: "Approve it", at: 1 },
  { text: "Approved. Maya knows.", at: 3 },
  { mine: true, text: "What's next today?", at: 5 },
  { text: "Product review at 10:00.", at: 7 },
];

const BEATS = [1300, 700, 900, 1500, 1200, 700, 900, 2800, 600];
const REST = 3;
const WIDENS = 4;
const CLEARS = 8;

/** One chat on a phone. Halfway through, the phone stretches into a browser window and the chat goes on. */
export function PhoneScene() {
  const { ref, step } = useScene<HTMLDivElement>(BEATS, REST);
  const wide = step >= WIDENS && step < CLEARS;
  return (
    <div className={part("screen-scene", wide)} ref={ref} aria-hidden="true">
      <Pal name="planner" pose={{ lookX: 0.9, lookY: -0.2, tilt: 6, mood: step === REST ? "happy" : "awake" }} />
      <Pal name="inbox" pose={{ lookX: -0.9, lookY: -0.3, tilt: -6, mood: "awake" }} blinkDelay={-2} />
      <div className="screen">
        <div className="screen-bar">
          <i />
          <i />
          <i />
        </div>
        <div className="screen-side">
          {BOTS.map((row, index) => (
            <span className={index === 0 ? "open" : undefined} key={row.bot}>
              <Mascot name={row.bot} size={28} />
              <span>
                <strong>{row.name}</strong>
                <em>{row.preview}</em>
              </span>
            </span>
          ))}
        </div>
        <div className="screen-chat">
          <span className="app-surface app-chat-chip">
            <Mascot name="planner" size={22} />
            Planner
          </span>
          {TALK.map((line) => (
            <div className={line.mine ? "scene-stack screen-line mine" : "scene-stack screen-line"} key={line.text}>
              {line.mine ? null : (
                <span className={part("fade typing", step > 0 && line.at === step + 1)}>
                  <i />
                  <i />
                  <i />
                </span>
              )}
              <div className={part("beat", step >= line.at && step < CLEARS)}>
                <AppBubble mine={line.mine}>{line.text}</AppBubble>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
