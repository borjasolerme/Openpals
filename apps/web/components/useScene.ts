"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Plays a scene as numbered steps on one clock, so its parts cannot drift apart. `beats[n]` is how long step n lasts, in ms.
 * It runs only while on screen. Without JavaScript, or with reduced motion, the scene rests on step `rest`.
 */
export function useScene<T extends HTMLElement>(beats: readonly number[], rest = beats.length - 1) {
  const ref = useRef<T>(null);
  const [step, setStep] = useState(rest);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setStep(0);
    const observer = new IntersectionObserver(([entry]) => setPlaying(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => setStep((step + 1) % beats.length), beats[step]);
    return () => window.clearTimeout(id);
  }, [beats, playing, step]);

  return { ref, step };
}

/** Class names for a part of a scene that is showing (`on`) or waiting. */
export function part(name: string, on: boolean): string {
  return on ? `${name} on` : name;
}
