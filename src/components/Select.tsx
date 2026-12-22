import { useRef, type ComponentProps, type Ref } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { SelectList } from "./ui/SelectList";
import { useSelectList } from "./ui/use-select-list";

const VARIANTS = {
  field: "ui-field text-ink",
  pill: "rounded-full bg-fill font-medium text-ink hover:bg-fill-strong",
  ghost: "rounded-lg border-[0.5px] [border-color:var(--settings-edge,var(--color-line-subtle))] bg-transparent text-ink hover:bg-fill [field-sizing:content]",
  quiet: "rounded-md bg-fill-subtle text-ink hover:bg-fill",
} as const;

const GHOST = { select: "h-control py-0 pl-2.5 pr-4.5 text-base", chevron: "right-1" };

// The 14px chevron draws its stroke ~3.5px inside its box, so the box sits that much nearer the edge than the text's padding.
const SIZES = {
  md: { select: "h-control-lg py-0 pl-3 pr-9 text-base", chevron: "right-2" },
  sm: { select: "h-control min-h-0 py-0 pl-2.5 pr-8 text-sm", chevron: "right-1.5" },
} as const;

function assign<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
}

/**
 * A native `<select>`, with its own look for the open list on a computer. The element itself stays: forms, labels,
 * screen readers and `onChange` meet a real select, and a phone keeps the system's picker.
 */
export function Select({
  className,
  variant = "field",
  size = "md",
  ref,
  onMouseDown,
  onKeyDown,
  onBlur,
  ...props
}: Omit<ComponentProps<"select">, "size"> & { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES }) {
  const selectRef = useRef<HTMLSelectElement>(null);
  const list = useSelectList(selectRef);
  return (
    <div className={cn("relative inline-flex min-w-0", className)}>
      {/* The platform draws its own open list white by default while the options inherit the skin's ink, so they get the menu colour. */}
      <select
        {...props}
        {...list.selectProps}
        ref={(node) => { selectRef.current = node; assign(ref, node); }}
        onMouseDown={(event) => { onMouseDown?.(event); if (!event.defaultPrevented) list.onMouseDown(event); }}
        onKeyDown={(event) => { onKeyDown?.(event); if (!event.defaultPrevented) list.onKeyDown(event); }}
        onBlur={(event) => { onBlur?.(event); list.close(); }}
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
      {list.shown && <SelectList {...list.listProps} />}
    </div>
  );
}
