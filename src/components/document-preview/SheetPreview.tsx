import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import type { DocumentViewerProps } from "./DocumentFilePreview";
import { StageGrid } from "../file-stage/StageGrid";
import { StageLoading, StageMessage, StageNotice } from "../file-stage/StageParts";
import { documentProblem, runDocumentWorker } from "@/lib/document-preview";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { WorkbookPreview } from "@/lib/workbook";

/** Arrow keys, Home and End move between tabs, as in the ARIA tabs pattern. */
export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export default function SheetPreview({ bytes, name, onProblem }: DocumentViewerProps) {
  const [book, setBook] = useState<WorkbookPreview | null>(null);
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const worker = new Worker(new URL("../../lib/workbook.worker.ts", import.meta.url), { type: "module" });
    runDocumentWorker<WorkbookPreview>(worker, bytes, controller.signal)
      .then((read) => { if (!controller.signal.aborted) setBook(read); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) onProblem(documentProblem(reason)); });
    return () => controller.abort();
  }, [bytes, onProblem]);
  if (!book) return <StageLoading label={t("document.loading")} />;
  if (book.sheets.length === 0) return <StageMessage><p>{t("document.empty")}</p></StageMessage>;
  const sheet = book.sheets[selected] ?? book.sheets[0]!;
  const several = book.sheets.length > 1;
  const choose = (index: number) => { setSelected(index); tabs.current[index]?.focus(); };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = nextTabIndex(event.key, index, book.sheets.length);
    if (next === null) return;
    event.preventDefault();
    choose(next);
  };
  return <>
    <StageNotice>{t("document.cachedValues")}</StageNotice>
    {book.totalSheets > book.sheets.length && <StageNotice>{t("document.sheetsCut", { shown: book.sheets.length.toLocaleString(), total: book.totalSheets.toLocaleString() })}</StageNotice>}
    {(sheet.rowsCut || sheet.columnsCut) && !sheet.tooBig && <StageNotice>{t("document.sheetCut", {
      rows: Math.min(sheet.totalRows, sheet.rowNumbers.at(-1) ?? 0).toLocaleString(), totalRows: sheet.totalRows.toLocaleString(),
      columns: sheet.columns.length.toLocaleString(), totalColumns: sheet.totalColumns.toLocaleString(),
    })}</StageNotice>}
    <div id="sheet-panel" role={several ? "tabpanel" : undefined} aria-labelledby={several ? `sheet-tab-${selected}` : undefined} className="flex min-h-0 flex-1 flex-col">
      {sheet.tooBig ? <StageMessage><p>{t("document.sheetTooBig")}</p></StageMessage>
        : sheet.rows.length === 0 ? <StageMessage><p>{t("document.emptySheet")}</p></StageMessage>
        : <StageGrid key={selected} label={`${name.replace(/\.[^.]+$/, "")} - ${sheet.name}`} headers={sheet.columns} letters={sheet.columns}
            rows={sheet.rows} rowNumbers={sheet.rowNumbers} sheet={several ? sheet.name : undefined} />}
    </div>
    {several && <div role="tablist" aria-label={t("document.sheets")} className="flex shrink-0 gap-1 overflow-x-auto border-t border-hairline/40 bg-panel px-2 py-1">
      {book.sheets.map((entry, index) => <button key={index} ref={(element) => { tabs.current[index] = element; }} type="button" role="tab" id={`sheet-tab-${index}`}
        aria-selected={index === selected} aria-controls="sheet-panel" tabIndex={index === selected ? 0 : -1}
        onClick={() => setSelected(index)} onKeyDown={(event) => onKeyDown(event, index)}
        className={cn("shrink-0 rounded-md px-3 py-1 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60",
          index === selected ? "bg-fill-strong font-medium text-ink" : "text-ink-secondary hover:bg-fill hover:text-ink")}>
        {entry.hidden ? t("document.hiddenSheet", { name: entry.name }) : entry.name}
      </button>)}
    </div>}
  </>;
}
