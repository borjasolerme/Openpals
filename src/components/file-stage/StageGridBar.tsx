import { useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";

import { cn } from "@/lib/cn";
import { useCopyFeedback } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";

/** The line above a grid: the address and whole value of the cell in use, which the narrow cell may cut. */
export function StageGridBar({ address, value, selection, count, notes = [] }: {
  address: string | null;
  /** Null while no cell is selected. */
  value: string | null;
  /** What the copy button copies. */
  selection: string;
  count: number;
  notes?: readonly string[];
}) {
  const [tall, setTall] = useState(false);
  const { state: copying, copy } = useCopyFeedback(selection);
  const hint = [t("stage.grid.rows", { count }), ...notes, t("stage.grid.hint", { copy: isMacPlatform() ? "⌘C" : "Ctrl+C" })].join(" · ");
  return <div data-stage-chrome="" className={cn("mb-3 flex shrink-0 items-start gap-2 border-b-[0.5px] border-line px-3 text-sm", tall ? "h-28" : "h-9")}>
    {address && <span className="mt-1.5 flex h-6 min-w-11 shrink-0 items-center justify-center rounded-sm bg-fill px-1.5 text-xs text-ink-secondary tabular-nums">{address}</span>}
    <p role="status" title={value === null ? hint : undefined} className={cn("min-w-0 flex-1 self-stretch py-2 select-text", tall ? "overflow-auto break-words whitespace-pre-wrap" : "truncate", value ? "text-ink" : "text-ink-tertiary")}>
      {value === null ? hint : value || t("stage.grid.emptyCell")}
    </p>
    {address && <button type="button" className="table-action mt-1" aria-label={t("stage.grid.copy")} title={t("stage.grid.copy")} onClick={copy}>
      {copying === "copied" ? <Check size={14} className="text-success" /> : <Copy size={14} />}
    </button>}
    <button type="button" className="table-action mt-1" aria-expanded={tall} aria-label={t(tall ? "stage.grid.less" : "stage.grid.more")} title={t(tall ? "stage.grid.less" : "stage.grid.more")} onClick={() => setTall(!tall)}>
      <ChevronDown size={14} className={cn("transition-transform duration-fast", tall && "rotate-180")} />
    </button>
  </div>;
}
