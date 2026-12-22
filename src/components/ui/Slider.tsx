import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/cn";

export interface SliderProps extends Omit<ComponentProps<"input">, "type" | "size" | "value" | "min" | "max" | "defaultValue"> {
  value: number;
  min?: number;
  max?: number;
}

/** A value picked along a track, filled in ink up to its knob. */
export function Slider({ value, min = 0, max = 100, className, style, ...props }: SliderProps) {
  const share = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      className={cn("ui-slider", className)}
      style={{ "--slider-value": `${share * 100}%`, ...style } as CSSProperties}
      {...props}
    />
  );
}
