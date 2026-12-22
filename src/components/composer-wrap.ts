import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { reducedMotion } from "@/lib/reduced-motion";

const ONE_ROW_PX = 44;

/**
 * Simple: the pill's height follows what it holds in one glide, growing upwards from a still bottom row. Its margin
 * makes up the difference while it moves, so the space it takes in the page changes once and the conversation is not
 * laid out again on every frame. Returns whether the pill is past its one row.
 */
export function useGlidingPill(shellRef: RefObject<HTMLElement | null>, contentRef: RefObject<HTMLElement | null>, on: boolean): boolean {
  const [tall, setTall] = useState(false);
  const settled = useRef<number | null>(null);
  useLayoutEffect(() => {
    const shell = shellRef.current;
    const content = contentRef.current;
    if (!on || !shell || !content || typeof ResizeObserver === "undefined") return;
    let glide: Animation | null = null;
    const measure = () => {
      const style = getComputedStyle(shell);
      const next = content.offsetHeight + (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const from = glide?.playState === "running" ? shell.getBoundingClientRect().height : settled.current;
      if (next === settled.current) return;
      settled.current = next;
      setTall(next > ONE_ROW_PX + 0.5);
      glide?.cancel();
      glide = null;
      if (from === null || typeof shell.animate !== "function" || reducedMotion()) return;
      glide = shell.animate(
        [
          { height: `${from}px`, marginTop: `${next - from}px`, overflow: "clip" },
          { height: `${next}px`, marginTop: "0px", overflow: "clip" },
        ],
        { duration: parseFloat(style.transitionDuration) * 1000, easing: style.getPropertyValue("--ease-glide") || "ease-out" },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => {
      observer.disconnect();
      glide?.cancel();
      settled.current = null;
    };
  }, [shellRef, contentRef, on]);
  return on && tall;
}

/**
 * A message past one line takes the composer's full width above the buttons instead of wrapping in the gap between
 * them. `wrapAt` is the length from which it stays there: the length at which the one-row field wrapped, so wider text
 * on its own line cannot flip back and forth, or, with `untilEmpty`, any text at all.
 */
export function useStackedField(inputRef: RefObject<HTMLTextAreaElement | null>, { on, untilEmpty }: { on: boolean; untilEmpty: boolean }, text: string): boolean {
  const [wrapAt, setWrapAt] = useState<number | null>(null);
  const hasBreak = text.includes("\n");
  const stacked = on && (hasBreak || (wrapAt !== null && text.length >= wrapAt));
  useLayoutEffect(() => {
    if (on && untilEmpty && hasBreak) setWrapAt(1);
  }, [on, untilEmpty, hasBreak]);
  // Width changes (a resized window, a panel opening) can wrap the one-row field too, so watch its size, not just the text.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!on || stacked || !input || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      // An empty field's height is its placeholder's, which may wrap; that is not a message. The next message measures afresh.
      if (!input.value) return setWrapAt(null);
      const style = getComputedStyle(input);
      const line = parseFloat(style.lineHeight) || 24;
      const content = input.scrollHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
      if (content > line * 1.5) setWrapAt(untilEmpty ? 1 : input.value.length);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(input);
    return () => observer.disconnect();
  }, [inputRef, on, untilEmpty, stacked, text]);
  return stacked;
}
