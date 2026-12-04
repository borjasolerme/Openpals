import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

const VARIANTS = {
  field: "ui-field text-ink",
  pill: "h-8 rounded-full bg-fill font-medium text-ink hover:bg-fill-strong",
  ghost: "h-7 rounded-lg border-[0.5px] [border-color:var(--settings-edge,color-mix(in_srgb,var(--color-ink)_8%,transparent))] bg-transparent text-ink hover:bg-fill [field-sizing:content]",
  quiet: "rounded-md bg-fill-subtle text-ink outline-none hover:bg-fill focus-visible:ring-[1.5px] focus-visible:ring-focus",
} as const;

const GHOST = { select: "pl-2.5 pr-4.5 text-base", chevron: "right-1" };

// The 14px chevron draws its stroke ~3.5px inside its box, so the box sits that much nearer the edge than the text's padding.
const SIZES = {
  lg: { select: "h-control-lg py-0 pl-3 pr-9 text-base", chevron: "right-2" },
  md: { select: "h-control py-0 pl-3 pr-9 text-base", chevron: "right-2" },
  sm: { select: "h-control-sm py-0 pl-2.5 pr-8 text-sm", chevron: "right-1.5" },
} as const;

export function Select({
  className,
  variant = "field",
  size = "md",
  ...props
}: Omit<ComponentProps<"select">, "size"> & { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES }) {
  return (
    <div className={cn("relative inline-flex min-w-0", className)}>
      {/* The platform draws the open list (white by default) while the options inherit the skin's ink, so they get the menu colour. */}
      <select
        {...props}
        className={cn(
          "peer w-full min-w-0 cursor-pointer appearance-none truncate [color-scheme:var(--code-color-scheme)] [&_option]:bg-menu [&_option]:text-ink disabled:cursor-default disabled:opacity-50",
          VARIANTS[variant],
          variant === "ghost" ? GHOST.select : SIZES[size].select,
        )}
      />
      <ChevronDown
        size={variant === "ghost" ? 12 : 14}
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-secondary peer-disabled:opacity-50",
          variant === "ghost" ? GHOST.chevron : SIZES[size].chevron,
        )}
      />
    </div>
  );
}
