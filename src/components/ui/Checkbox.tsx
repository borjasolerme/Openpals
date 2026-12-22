import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type ChoiceProps = Omit<ComponentProps<"input">, "type" | "size">;

/** A tick box; put it inside the `<label>` that names it. A setting that applies at once is a `Switch`. */
export function Checkbox({ className, ...props }: ChoiceProps) {
  return <input type="checkbox" className={cn("ui-checkbox", className)} {...props} />;
}

/** One of a named group of choices; put it inside the `<label>` that names it. */
export function Radio({ className, ...props }: ChoiceProps) {
  return <input type="radio" className={cn("ui-radio", className)} {...props} />;
}
