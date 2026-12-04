import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  /** One line that says what this place is for. */
  title: ReactNode;
  /** A quiet glyph above the title, in a neutral tile: the page's one accent stays on its action. */
  icon?: ReactNode;
  description?: ReactNode;
  /** What to do first: usually one primary Button. */
  actions?: ReactNode;
  /** `page` centres it in an empty page; `inset` draws it as a dashed well inside a list. */
  kind?: "page" | "inset";
  className?: string;
}

/** What a list or a page shows before it has anything in it. */
export function EmptyState({ title, icon, description, actions, kind = "page", className }: EmptyStateProps) {
  return (
    <section
      aria-label={typeof title === "string" ? title : undefined}
      className={cn(
        "flex flex-col items-center text-center",
        kind === "page" ? "px-6 py-16 max-sm:py-12" : "min-h-32 justify-center rounded-2xl border border-dashed border-line-strong px-5 py-6",
        className,
      )}
    >
      {icon && <div aria-hidden="true" className="mb-3 flex size-11 items-center justify-center rounded-xl bg-fill text-ink-secondary [&>svg]:size-5">{icon}</div>}
      <h2 className={cn("text-balance font-semibold text-ink", kind === "page" ? "text-xl" : "text-lg")}>{title}</h2>
      {description && <div className="mt-1.5 max-w-sm text-pretty text-base text-ink-secondary">{description}</div>}
      {actions && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </section>
  );
}
