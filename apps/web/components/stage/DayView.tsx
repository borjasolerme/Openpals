"use client";

import type { CSSProperties, ReactNode } from "react";
import { AppAutomation, AppBubble, AppCaption, AppFile, AppRun } from "../app/AppUi";
import type { MascotName } from "../Mascot";
import { Pal } from "../Pal";
import { useRoll } from "../useRoll";
import { part, useScene } from "../useScene";

const DAY = 24 * 60;
const SUNRISE = 6 * 60;
const SUNSET = 20 * 60;

const JOBS: Array<{ bot: MascotName; name: string; minute: number; title: string; when: string; sends: ReactNode }> = [
  {
    bot: "planner",
    name: "Planner",
    minute: 8 * 60,
    title: "Morning brief",
    when: "Every weekday at 8:00",
    sends: (
      <AppBubble>
        Morning. Here&apos;s your day.
        <ul>
          <li>
            <strong>10:00</strong> Product review
          </li>
          <li>
            <strong>13:30</strong> Hiring sync
          </li>
          <li>
            <strong>16:00</strong> Focus time, held for you
          </li>
        </ul>
      </AppBubble>
    ),
  },
  {
    bot: "travel",
    name: "Travel",
    minute: 13 * 60 + 12,
    title: "Flight check-in",
    when: "When Gmail gets a booking",
    sends: (
      <>
        <AppBubble>You&apos;re checked in. Seat 14A.</AppBubble>
        <AppFile kind="pdf" name="boarding-pass.pdf" detail="PDF · 84 KB" />
      </>
    ),
  },
  {
    bot: "inbox",
    name: "Inbox",
    minute: 17 * 60 + 30,
    title: "Tidy the inbox",
    when: "Every weekday at 17:30",
    sends: (
      <AppBubble>
        Two things need you.
        <ul>
          <li>
            <strong>Ana</strong> waits for the signed contract
          </li>
          <li>
            <strong>Venue invoice</strong> due Friday
          </li>
        </ul>
      </AppBubble>
    ),
  },
  {
    bot: "developer",
    name: "Developer",
    minute: 2 * 60,
    title: "Nightly tests",
    when: "Every day at 2:00",
    sends: (
      <AppRun name="Nightly tests" time="02:00">
        All 214 tests pass.
      </AppRun>
    ),
  },
];
const HOURS = [6, 12, 18, 0, 6];
const DAY_BEATS = JOBS.map(() => 3400);

export const DAY_MS = DAY_BEATS.reduce((sum, beat) => sum + beat, 0);

/** Where a minute falls on a ground line that runs from sunrise to sunrise. */
function across(minute: number): string {
  return `${(((minute - SUNRISE + DAY) % DAY) / DAY) * 100}%`;
}

function clock(minute: number): string {
  const whole = Math.floor(minute);
  return [Math.floor(whole / 60), whole % 60].map((value) => String(value).padStart(2, "0")).join(":");
}

/** One day going by: the clock rolls to each automation, its bot wakes up and reports, and the night falls. */
export function DayView() {
  const { ref, step } = useScene<HTMLDivElement>(DAY_BEATS, 0);
  const now = useRoll(JOBS[step].minute, DAY);
  const arrived = now === JOBS[step].minute;
  const night = now < SUNRISE || now >= SUNSET;

  return (
    <div className={night ? "day night" : "day"} ref={ref} aria-hidden="true">
      <div className="day-stars" />
      <div className="day-now">
        <div>
          <span className="day-clock">{clock(now)}</span>
          <div className="scene-stack">
            {JOBS.map((job, index) => (
              <div className={part("fade", index === step)} key={job.title}>
                <AppAutomation name={job.title} bot={job.name} when={job.when} />
              </div>
            ))}
          </div>
        </div>
        <div className="scene-stack">
          {JOBS.map((job, index) => (
            <div className={part("day-message beat", index === step && arrived)} key={job.title}>
              {job.bot !== "developer" && <AppCaption name={job.title} time={clock(job.minute)} />}
              {job.sends}
            </div>
          ))}
        </div>
      </div>

      <div className="day-ground">
        {JOBS.map((job, index) => {
          const active = index === step && arrived;
          const towards = Math.sign(((JOBS[step].minute - SUNRISE + DAY) % DAY) - ((job.minute - SUNRISE + DAY) % DAY));
          return (
            <div className={part("day-pal", active)} style={{ left: across(job.minute) } as CSSProperties} key={job.bot}>
              <Pal
                name={job.bot}
                pose={{ lookX: towards * 0.8, lookY: 0, tilt: active ? 0 : towards * 5, mood: active ? "happy" : night ? "asleep" : "awake" }}
                blinkDelay={-index * 1.3}
              />
            </div>
          );
        })}
        <i className="day-marker" style={{ left: across(now) }} />
        {HOURS.map((hour, index) => (
          <span className="day-hour" style={{ left: `${index * 25}%` }} key={`${hour}-${index}`}>
            {String(hour).padStart(2, "0")}
          </span>
        ))}
      </div>
    </div>
  );
}
