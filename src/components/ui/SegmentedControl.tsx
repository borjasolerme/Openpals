import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { chooseWithArrows } from "./roving-focus";

export interface Segment<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
}

export interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly Segment<T>[];
  /** Null while none of the options is the current one. */
  value: T | null | undefined;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  /** Shares the row's width among the options. */
  fill?: boolean;
  /** A `data-*` attribute that carries each option's value. */
  attr?: `data-${string}`;
  className?: string;
}

/** Moves the highlight under the chosen option. The first placement is instant; later ones glide. */
function useHighlight(value: string | null | undefined, options: readonly unknown[]) {
  const track = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const row = track.current, mark = highlight.current;
    if (!row || !mark) return;
    const place = () => {
      const chosen = row.querySelector<HTMLElement>('[aria-checked="true"]');
      mark.hidden = !chosen;
      if (!chosen) return;
      mark.style.width = `${chosen.offsetWidth}px`;
      mark.style.transform = `translateX(${chosen.offsetLeft}px)`;
    };
    place();
    const settle = requestAnimationFrame(() => { mark.dataset.placed = ""; });
    const observer = new ResizeObserver(place);
    observer.observe(row);
    return () => { cancelAnimationFrame(settle); observer.disconnect(); };
  }, [value, options.length]);
  return { track, highlight };
}

/** A row of mutually exclusive choices on one track; the arrow keys move between them. A view switch is `Tabs`. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, size = "md", fill = false, attr, className }: SegmentedControlProps<T>) {
  const { track, highlight } = useHighlight(value, options);
  const reachable = value ?? options.find((option) => !option.disabled)?.value;
  return (
    <div
      ref={track}
      role="radiogroup"
      aria-label={label}
      onKeyDown={chooseWithArrows}
      className={cn("relative inline-flex shrink-0 items-center rounded-full bg-fill p-0.5", size === "sm" ? "h-control-sm" : "h-8", fill && "flex w-full", className)}
    >
      <span ref={highlight} aria-hidden="true" hidden
        className="absolute start-0 inset-y-0.5 rounded-full bg-fill-strong data-placed:transition-[transform,width] data-placed:duration-base data-placed:ease-heavy" />
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={option.value === reachable ? 0 : -1}
            title={option.title}
            disabled={option.disabled}
            {...(attr ? { [attr]: option.value } : {})}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative flex h-full min-w-0 items-center justify-center rounded-full px-2.5 transition-colors duration-fast focus-visible:-outline-offset-2",
              "disabled:cursor-not-allowed disabled:text-ink-tertiary",
              size === "sm" ? "text-sm" : "text-base",
              fill && "flex-auto",
              on ? "text-ink" : "text-ink-secondary enabled:hover:text-ink",
            )}
          >
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
