"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { MascotName } from "./Mascot";
import { Pal, RESTING, type Pose } from "./Pal";
import { usePlaying } from "./usePlaying";

const PALS: MascotName[] = ["planner", "writer", "sun", "developer", "inbox", "travel", "saucer", "researcher", "designer", "asteroid"];
const CHANGE_MS = 380;

function randomPose(): Pose {
  return {
    lookX: Math.random() * 2 - 1,
    lookY: Math.random() * 1.6 - 0.8,
    tilt: Math.round(Math.random() * 32 - 16),
    mood: Math.random() < 0.3 ? "happy" : "awake",
  };
}

/** All ten mascots in a row. One changes its pose every moment, and they all watch the pointer when it is near. */
export function PalRow() {
  const ref = useRef<HTMLDivElement>(null);
  const playing = usePlaying(ref);
  const [poses, setPoses] = useState<Pose[]>(() => PALS.map(() => RESTING));
  const [watching, setWatching] = useState(false);

  useEffect(() => {
    if (!playing || watching) return;
    let last = -1;
    const id = window.setInterval(() => {
      let next = Math.floor(Math.random() * PALS.length);
      if (next === last) next = (next + 1) % PALS.length;
      last = next;
      setPoses((current) => current.map((pose, index) => (index === next ? randomPose() : pose)));
    }, CHANGE_MS);
    return () => window.clearInterval(id);
  }, [playing, watching]);

  const watch = (event: PointerEvent) => {
    if (!playing || event.pointerType !== "mouse" || !ref.current) return;
    setWatching(true);
    const boxes = Array.from(ref.current.children, (child) => child.getBoundingClientRect());
    setPoses(
      boxes.map((box) => {
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height / 2);
        const distance = Math.hypot(dx, dy);
        const reach = Math.max(distance, box.width);
        return { lookX: dx / reach, lookY: dy / reach, tilt: Math.round((dx / reach) * 8), mood: distance < box.width / 2 ? "happy" : "awake" };
      }),
    );
  };

  return (
    <div className="pals" data-reveal ref={ref} onPointerMove={watch} onPointerLeave={() => setWatching(false)} aria-hidden="true">
      {PALS.map((name, index) => (
        <span key={name}>
          <Pal name={name} pose={poses[index]} blinkDelay={-index * 1.3} />
        </span>
      ))}
    </div>
  );
}
