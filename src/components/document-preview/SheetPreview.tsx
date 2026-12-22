import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import type { DocumentViewerProps } from "./DocumentFilePreview";
import { StageGrid } from "../file-stage/StageGrid";
import { ELEVATED_CONTROL } from "../elevated";
import { StageLoading, StageMessage } from "../file-stage/StageParts";
import { useStage } from "../file-stage/stage-context";
import { tabPanelProps, Tabs } from "../ui/Tabs";
import { documentProblem, runDocumentWorker } from "@/lib/document-preview";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { WorkbookPreview } from "@/lib/workbook";

export default function SheetPreview({ bytes, name, onProblem }: DocumentViewerProps) {
  const [book, setBook] = useState<WorkbookPreview | null>(null);
  const [selected, setSelected] = useState(0);
  const { actions, jump } = useStage();
  useEffect(() => {
    const controller = new AbortController();
    const worker = new Worker(new URL("../../lib/workbook.worker.ts", import.meta.url), { type: "module" });
    runDocumentWorker<WorkbookPreview>(worker, bytes, controller.signal)
      .then((read) => { if (!controller.signal.aborted) setBook(read); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) onProblem(documentProblem(reason)); });
    return () => controller.abort();
  }, [bytes, onProblem]);
  const wanted = jump?.spot.cells?.sheet;
  useEffect(() => {
    const index = wanted === undefined ? -1 : book?.sheets.findIndex((entry) => entry.name === wanted) ?? -1;
    if (index >= 0) setSelected(index);
  }, [wanted, book]);
  if (!book) return <StageLoading label={t("document.loading")} />;
  if (book.sheets.length === 0) return <StageMessage>{t("document.empty")}</StageMessage>;
  const sheet = book.sheets[selected] ?? book.sheets[0]!;
  const several = book.sheets.length > 1;
  const notes = [
    t("document.cachedValues"),
    book.totalSheets > book.sheets.length && t("document.sheetsCut", { shown: book.sheets.length.toLocaleString(), total: book.totalSheets.toLocaleString() }),
    (sheet.rowsCut || sheet.columnsCut) && !sheet.tooBig && t("document.sheetCut", {
      rows: Math.min(sheet.totalRows, sheet.rowNumbers.at(-1) ?? 0).toLocaleString(), totalRows: sheet.totalRows.toLocaleString(),
      columns: sheet.columns.length.toLocaleString(), totalColumns: sheet.totalColumns.toLocaleString(),
    }),
  ].filter((note): note is string => Boolean(note));
  const view = sheet.tooBig ? <StageMessage>{t("document.sheetTooBig")}</StageMessage>
    : sheet.rows.length === 0 ? <StageMessage>{t("document.emptySheet")}</StageMessage>
    : <StageGrid key={selected} label={`${name.replace(/\.[^.]+$/, "")} - ${sheet.name}`} letters={sheet.columns}
        rows={sheet.rows} rowNumbers={sheet.rowNumbers} sheet={several ? sheet.name : undefined} notes={notes} />;
  if (!several) return view;
  return <>
    {actions && createPortal(<Tabs id="sheets" label={t("document.sheets")} value={selected} onChange={setSelected} className={cn("max-w-115", ELEVATED_CONTROL, "rounded-full p-[3px]")}
      options={book.sheets.map((entry, index) => ({ value: index, label: entry.hidden ? t("document.hiddenSheet", { name: entry.name }) : entry.name }))} />, actions)}
    <div {...tabPanelProps("sheets", selected)} className="flex min-h-0 flex-1 flex-col">{view}</div>
  </>;
}
