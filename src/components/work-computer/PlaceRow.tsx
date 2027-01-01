import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { rowCls, titleCls } from "../bot-panel/rows";

export function PlaceRow({ choice, title, checked, onChoose, aside, disabled, help }: {
  choice: string; title: string; checked: boolean; onChoose: () => void; aside?: ReactNode; disabled?: boolean; help?: ReactNode;
}) {
  return (
    <div>
      <div className={cn(rowCls, "py-0 md:py-0")}>
        <button type="button" role="radio" data-panel-choice={choice} aria-checked={checked} disabled={disabled} onClick={onChoose}
          className={cn("flex min-h-11.5 min-w-0 flex-1 items-center text-left disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8", titleCls)}>
          <span className="truncate">{title}</span>
        </button>
        {aside}
        <span className="flex w-4 shrink-0 text-ink">{checked && <Check size={16} aria-hidden="true" />}</span>
      </div>
      {help && <p role="status" className="px-3.5 pb-2.5 text-base leading-snug text-ink-secondary" data-work-place-help>{help}</p>}
    </div>
  );
}
