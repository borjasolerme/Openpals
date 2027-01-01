import type { ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { RowIcon, rowCls, RowText } from "../bot-panel/rows";

/** One place in the list. The whole row chooses it; `hint` and `action` may hold their own controls. `action` takes the
 * place of the tick, and `children` open under the name. */
export function PlaceRow({ choice, icon, title, hint, checked, onChoose, disabled, action, children }: {
  choice: string; icon: LucideIcon; title: string; hint?: ReactNode; checked: boolean; onChoose: () => void; disabled?: boolean;
  action?: ReactNode; children?: ReactNode;
}) {
  return (
    <div>
      <div className={cn(rowCls, "relative")}>
        <button type="button" role="radio" data-panel-choice={choice} aria-checked={checked} aria-label={title} disabled={disabled} onClick={onChoose}
          className="absolute inset-0 enabled:hover:bg-fill disabled:cursor-not-allowed md:rounded-lg" />
        <div className={cn("pointer-events-none relative flex min-w-0 flex-1 items-center gap-[inherit] [&_button]:pointer-events-auto", disabled && "opacity-50")}>
          <RowIcon icon={icon} />
          <RowText title={<span className="block truncate">{title}</span>} hint={hint} />
          {action ?? (checked && <Check size={16} className="shrink-0 text-ink" aria-hidden="true" />)}
        </div>
      </div>
      {children && <div className="ps-10.5 pb-1 md:ps-7.5">{children}</div>}
    </div>
  );
}
