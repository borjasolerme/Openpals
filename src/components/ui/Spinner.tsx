import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export interface SpinnerProps extends Omit<ComponentProps<"span">, "children"> {
  size?: number;
  /** What is happening, for a spinner with no words beside it. */
  label?: string;
}

/** Something is under way. It takes the ink of the text around it. */
export function Spinner({ size = 24, label, className, style, ...props }: SpinnerProps) {
  return (
    <span
      {...(label ? { role: "status", "aria-label": label } : { "aria-hidden": true })}
      data-thin={size <= 16 ? "" : undefined}
      className={cn("ui-spinner", className)}
      style={{ width: size, height: size, ...style }}
      {...props}
    />
  );
}
