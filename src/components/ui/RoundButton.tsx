import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ELEVATED_CONTROL, ELEVATED_HOVER } from "../elevated";

/** The classes alone, for a menu trigger that draws its own button. */
export const roundButtonClass = cn(
  "flex size-9 shrink-0 items-center justify-center rounded-full text-ink [:root[data-skin=daylight]_&]:shadow-sm",
  "disabled:cursor-default disabled:text-ink-tertiary disabled:hover:bg-composer",
  ELEVATED_CONTROL, ELEVATED_HOVER,
);

export interface RoundButtonProps extends Omit<ComponentProps<"button">, "children" | "aria-label"> {
  /** What the button does, read by screen readers and shown as its tooltip. */
  label: string;
  icon: ReactNode;
}

/** The raised circle at the top of a panel or of the file viewer. */
export function RoundButton({ label, icon, className, type = "button", title, ...props }: RoundButtonProps) {
  return <button type={type} aria-label={label} title={title ?? label} className={cn(roundButtonClass, className)} {...props}>{icon}</button>;
}
