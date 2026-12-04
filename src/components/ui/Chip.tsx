import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** The chip's classes, for an `<a>` or `<label>` that must look like one. A chosen chip is solid ink: give it `aria-pressed`, `aria-checked`, `aria-selected` or `data-selected`. */
export function chipClass(size: "sm" | "md" = "md", className?: string): string {
  return cn("ui-chip", size === "sm" && "ui-chip-sm", className);
}

/** A filter or choice among several: a soft pill, solid ink while `selected`. */
export function Chip({ selected, size = "md", className, type = "button", ...props }: ComponentProps<"button"> & { selected?: boolean; size?: "sm" | "md" }) {
  return <button type={type} aria-pressed={selected} className={chipClass(size, className)} {...props} />;
}
