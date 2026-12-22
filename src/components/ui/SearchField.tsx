import type { Ref } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";

/** A list's own search: Escape clears it, and leaves it once it is empty. */
export function SearchField({ value, onChange, label, className, ref }: { value: string; onChange: (value: string) => void; label: string; className?: string; ref?: Ref<HTMLInputElement> }) {
  return (
    <div className={cn("flex h-9 items-center gap-2 rounded-full bg-fill px-3 text-ink-secondary focus-within:ring-focus touch:h-11", className)}>
      <Search size={15} aria-hidden="true" className="shrink-0" />
      <input
        ref={ref}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          if (value) onChange("");
          else event.currentTarget.blur();
        }}
        placeholder={label}
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-tertiary focus:outline-none"
      />
    </div>
  );
}
