"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Logo } from "../Logo";
import type { MascotName } from "../Mascot";
import { Pal } from "../Pal";
import { part, useScene } from "../useScene";
import { above, DEMO, DEMO_REST, FREE, give, spotOf, START, type Home, type Placed } from "./apps-board";

const TINTS: Record<string, string> = {
  Gmail: "#ea4335",
  GitHub: "#111111",
  "Google Calendar": "#4285f4",
  Slack: "#611f69",
  Notion: "#111111",
  Linear: "#5e6ad2",
  "Google Drive": "#4285f4",
  Figma: "#f24e1e",
  Stripe: "#635bff",
  HubSpot: "#ff7a59",
  Jira: "#0052cc",
  Sentry: "#362d59",
};

const HOLDERS: Array<{ bot: MascotName; name: string; home: 0 | 1 | 2 }> = [
  { bot: "inbox", name: "Inbox", home: 0 },
  { bot: "developer", name: "Developer", home: 1 },
  { bot: "planner", name: "Planner", home: 2 },
];

const BEATS = DEMO.map((beat) => beat.ms);
const DRAG_FROM_PX = 4;

type Drag = { app: string; fromX: number; fromY: number; dx: number; dy: number; over: Home };

/** Apps hang above three bots. Drag one onto a bot to hand it over, or press it to pass it along. A pointer shows how until someone tries. */
export function AppsScene() {
  const { ref, step } = useScene<HTMLDivElement>(BEATS, DEMO_REST);
  const [own, setOwn] = useState<Placed[] | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pleased, setPleased] = useState<Home>(FREE);
  const dragged = useRef(false);

  const beat = DEMO[step];
  const placed = own ?? beat.placed;
  const held = own ? null : beat.held;
  const reaching = drag?.over ?? held?.home ?? FREE;
  const happy = own ? pleased : beat.pleased;

  const homeAt = (event: PointerEvent): Home => {
    const box = ref.current!.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    if (x < 0 || x > 1 || y < 0.24 || y > 1) return FREE;
    return x < 0.35 ? 0 : x < 0.65 ? 1 : 2;
  };

  const hand = (app: string, home: Home) => {
    setOwn(give(placed, app, home));
    setPleased(home);
  };

  const grab = (event: PointerEvent, app: string) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = false;
    setOwn(placed);
    setDrag({ app, fromX: event.clientX, fromY: event.clientY, dx: 0, dy: 0, over: FREE });
  };

  const move = (event: PointerEvent) => {
    if (!drag) return;
    const dx = event.clientX - drag.fromX;
    const dy = event.clientY - drag.fromY;
    if (Math.hypot(dx, dy) > DRAG_FROM_PX) dragged.current = true;
    if (dragged.current) setDrag({ ...drag, dx, dy, over: homeAt(event) });
  };

  const drop = (event: PointerEvent) => {
    if (drag && dragged.current) hand(drag.app, homeAt(event));
    setDrag(null);
  };

  return (
    <div className="apps ground" ref={ref}>
      {HOLDERS.map(({ bot, home }) => (
        <span className={part("apps-bot", home === reaching)} style={{ left: above(home).left }} key={bot}>
          <Pal
            name={bot}
            pose={{ lookX: reaching === FREE ? 0 : Math.sign(reaching - home) * 0.8, lookY: -0.7, tilt: 0, mood: home === happy || home === reaching ? "happy" : "awake" }}
            blinkDelay={-home * 1.3}
          />
        </span>
      ))}
      {START.map(({ app }) => {
        const home = placed.find((item) => item.app === app)!.home;
        const moving = drag?.app === app;
        const carried = held?.app === app ? held.spot : null;
        const next = (home === 2 ? FREE : home + 1) as Home;
        return (
          <button
            type="button"
            className={moving ? "apps-icon moving" : "apps-icon"}
            style={{ ...(carried ?? spotOf(placed, app)), "--tint": TINTS[app], zIndex: moving || carried ? 2 : 1, translate: moving ? `${drag.dx}px ${drag.dy}px` : undefined } as CSSProperties}
            aria-label={`${app}, ${home === FREE ? "not in use" : `used by ${HOLDERS[home].name}`}. ${next === FREE ? "Take it back" : `Give it to ${HOLDERS[next].name}`}`}
            onPointerDown={(event) => grab(event, app)}
            onPointerMove={move}
            onPointerUp={drop}
            onPointerCancel={() => setDrag(null)}
            onClick={() => {
              if (!dragged.current) hand(app, next);
              dragged.current = false;
            }}
            key={app}
          >
            <Logo name={app} size={20} />
          </button>
        );
      })}
      <svg className={part("apps-hand", !own)} viewBox="0 0 16 16" width="26" height="26" style={beat.hand} aria-hidden="true">
        <path d="M2 1l11 7-5 1-2 5z" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
