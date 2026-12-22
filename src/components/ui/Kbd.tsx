import { cn } from "@/lib/cn";

/** A shortcut as key caps, one per key. */
export function KeyCaps({ keys, className }: { keys: readonly string[]; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5", className)}>
      {keys.map((key, index) => (
        <kbd key={index} className="inline-flex h-control-xs min-w-5 items-center justify-center rounded-md border-[0.5px] border-line-subtle bg-fill px-1.25 font-sans text-sm tabular-nums text-ink-secondary">
          {key}
        </kbd>
      ))}
    </span>
  );
}
