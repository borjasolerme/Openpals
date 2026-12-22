"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { DownloadButton } from "../Download";
import type { MascotName } from "../Mascot";
import { Pal } from "../Pal";
import { prefersStill, usePlaying } from "../usePlaying";
import { part } from "../useScene";

/** Where each bot lands, from the present's middle: they pile up on both sides of it. */
const GUESTS: Array<{ bot: MascotName; x: number; y: number }> = [
  { bot: "planner", x: -88, y: 0 },
  { bot: "travel", x: 88, y: 0 },
  { bot: "sun", x: 148, y: 0 },
  { bot: "inbox", x: -148, y: 0 },
  { bot: "designer", x: 120, y: -50 },
  { bot: "developer", x: -120, y: -50 },
  { bot: "researcher", x: 66, y: -84 },
  { bot: "writer", x: -66, y: -84 },
  { bot: "saucer", x: 134, y: -95 },
  { bot: "asteroid", x: -134, y: -104 },
];
const RESTING_GUESTS = 4;
const FIRST_GUESTS = 2;
const GUEST_MS = 1100;

/** A present. Two bots jump out on their own, then each hover or press brings out one more. With all of them out they cheer, and the download is offered. */
export function GiftScene() {
  const ref = useRef<HTMLDivElement>(null);
  const playing = usePlaying(ref);
  const [guests, setGuests] = useState(RESTING_GUESTS);
  const [opened, setOpened] = useState(0);
  const [touched, setTouched] = useState(false);
  const everyoneIsOut = guests === GUESTS.length;

  useLayoutEffect(() => {
    if (!prefersStill()) setGuests(0);
  }, []);

  const open = () => {
    setGuests((count) => Math.min(count + 1, GUESTS.length));
    setOpened((count) => count + 1);
  };

  const openByHand = () => {
    setTouched(true);
    open();
  };

  useEffect(() => {
    if (!playing || touched || guests >= FIRST_GUESTS) return;
    const id = window.setTimeout(open, GUEST_MS);
    return () => window.clearTimeout(id);
  }, [guests, playing, touched]);

  return (
    <div className="gift ground" ref={ref}>
      <div className="gift-offer" aria-live="polite">
        {everyoneIsOut ? (
          <>
            <strong>Take them home.</strong>
            <DownloadButton />
          </>
        ) : null}
      </div>
      {GUESTS.map(({ bot, x, y }, index) => (
        <span className={part("gift-guest", index < guests)} style={{ "--x": `calc(${x}px * var(--fit))`, "--y": `calc(${y}px * var(--fit))`, "--at": index } as CSSProperties} aria-hidden="true" key={bot}>
          <span className={everyoneIsOut ? "gift-cheer" : undefined} key={everyoneIsOut ? opened : 0}>
            <Pal name={bot} pose={{ lookX: -Math.sign(x) * 0.6, lookY: 0, tilt: 0, mood: index === guests - 1 || everyoneIsOut ? "happy" : "awake" }} blinkDelay={-index * 1.3} />
          </span>
        </span>
      ))}
      <button
        type="button"
        className={part("gift-box", playing && opened > 0 && !touched)}
        aria-label={everyoneIsOut ? "Make the bots jump" : "Bring out a bot"}
        onPointerEnter={(event) => event.pointerType === "mouse" && openByHand()}
        onClick={openByHand}
      >
        <span className={opened > 0 ? "gift-lid opens" : "gift-lid"} key={opened}>
          <svg viewBox="0 0 60 28" width="60" height="28" aria-hidden="true">
            <path d="M30 26C22 6 6 2 5 12s14 14 25 14zM30 26C38 6 54 2 55 12s-14 14-25 14z" />
          </svg>
        </span>
      </button>
    </div>
  );
}
