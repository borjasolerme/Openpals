import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface NoteProps extends ComponentProps<"div"> {
  icon?: ReactNode;
}

/** Something to know about the setting or form around it: quiet grey, whatever its subject. */
export function Note({ icon, className, children, ...props }: NoteProps) {
  return (
    <div className={cn("flex items-start gap-2 rounded-xl bg-fill px-3 py-2 text-sm leading-relaxed text-ink-secondary", className)} {...props}>
      {icon && <span aria-hidden="true" className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}
