import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { RichTable } from "../RichTable";
import { DocumentLoading, DocumentNotice, DocumentToolbar, type DocumentViewerProps } from "./DocumentFilePreview";
import { documentProblem, runDocumentWorker } from "@/lib/document-preview";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { WorkbookPreview, WorkbookSheet } from "@/lib/workbook";

/** Arrow keys, Home and End move between tabs, as in the ARIA tabs pattern. */
export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export default function SheetPreview({ bytes, name, actions, onProblem }: DocumentViewerProps) {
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
  if (!book) return <DocumentLoading />;
  if (book.sheets.length === 0) return <div className="flex flex-col gap-2"><DocumentToolbar actions={actions} /><p className="p-8 text-center text-lg text-ink-secondary">{t("document.empty")}</p></div>;
  const sheet = book.sheets[selected] ?? book.sheets[0]!;
  const choose = (index: number) => { setSelected(index); tabs.current[index]?.focus(); };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = nextTabIndex(event.key, index, book.sheets.length);
    if (next === null) return;
    event.preventDefault();
    choose(next);
  };
  return <div className="flex flex-col gap-2">
    <DocumentToolbar actions={actions}>{t("document.cachedValues")}</DocumentToolbar>
    {book.sheets.length > 1 && <div role="tablist" aria-label={t("document.sheets")} className="flex gap-1 overflow-x-auto border-b border-hairline/40 pb-px">
      {book.sheets.map((entry, index) => <button key={index} ref={(element) => { tabs.current[index] = element; }} type="button" role="tab" id={`sheet-tab-${index}`}
        aria-selected={index === selected} aria-controls="sheet-panel" tabIndex={index === selected ? 0 : -1}
        onClick={() => setSelected(index)} onKeyDown={(event) => onKeyDown(event, index)}
        className={cn("shrink-0 rounded-t-lg px-3 py-1.5 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60",
          index === selected ? "bg-fill-strong font-medium text-ink" : "text-ink-secondary hover:bg-fill hover:text-ink")}>
        {entry.hidden ? t("document.hiddenSheet", { name: entry.name }) : entry.name}
      </button>)}
    </div>}
    {book.totalSheets > book.sheets.length && <DocumentNotice>{t("document.sheetsCut", { shown: book.sheets.length.toLocaleString(), total: book.totalSheets.toLocaleString() })}</DocumentNotice>}
    <div id="sheet-panel" role={book.sheets.length > 1 ? "tabpanel" : undefined} aria-labelledby={book.sheets.length > 1 ? `sheet-tab-${selected}` : undefined}>
      <SheetTable key={selected} sheet={sheet} name={`${name.replace(/\.[^.]+$/, "")} - ${sheet.name}`} />
    </div>
  </div>;
}

function SheetTable({ sheet, name }: { sheet: WorkbookSheet; name: string }) {
  const table = useMemo(() => ({
    columns: [{ text: t("document.row"), width: 72 }, ...sheet.columns.map((text) => ({ text }))],
    rows: sheet.rows.map((row, index) => [{ text: String(sheet.rowNumbers[index]) }, ...row.map((text) => ({ text }))]),
  }), [sheet]);
  if (sheet.tooBig) return <DocumentNotice>{t("document.sheetTooBig")}</DocumentNotice>;
  if (sheet.rows.length === 0) return <p className="p-8 text-center text-lg text-ink-secondary">{t("document.emptySheet")}</p>;
  return <div className="flex flex-col gap-2">
    {(sheet.rowsCut || sheet.columnsCut) && <DocumentNotice>{t("document.sheetCut", {
      rows: Math.min(sheet.totalRows, sheet.rowNumbers.at(-1) ?? 0).toLocaleString(), totalRows: sheet.totalRows.toLocaleString(),
      columns: sheet.columns.length.toLocaleString(), totalColumns: sheet.totalColumns.toLocaleString(),
    })}</DocumentNotice>}
    <RichTable {...table} name={name} expanded />
  </div>;
}
