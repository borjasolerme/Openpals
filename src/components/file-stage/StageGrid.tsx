import { useCallback, useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

import { useShownZoom, useStage, useStageMatches } from "./stage-context";
import { LinkedText } from "../LinkedText";
import { openExternalLink } from "@/lib/app-links";
import { cn } from "@/lib/cn";
import { cellBox, cellRangeLabel, cellRangeText, type CellPoint } from "@/lib/file-quote";
import { FIND_MAX_MATCHES, foldForFind } from "@/lib/find-in-text";
import { t } from "@/lib/i18n";
import { isTableNumber } from "@/lib/table-data";
import { firstLink } from "@/lib/text-links";

export interface StageGridProps {
  label: string;
  headers: readonly string[];
  /** Each column's spreadsheet letter, which a comment names a cell by. */
  letters: readonly string[];
  rows: readonly (readonly string[])[];
  rowNumbers: readonly number[];
  /** Named in a comment when the file has more than one sheet. */
  sheet?: string;
}

const ROW_HEIGHT = 30;
const FONT_SIZE = 14;
const CHARACTER_WIDTH = 7.6;
const COLUMN_WIDTHS = { min: 72, max: 360, padding: 24 };
const SETTLE_MS = 150;

interface CellSelection { anchor: CellPoint; focus: CellPoint }

function pointOf(target: EventTarget | null): CellPoint | null {
  const cell = (target as Element | null)?.closest?.<HTMLElement>("[data-column]");
  const row = cell?.parentElement?.dataset.row;
  return cell && row !== undefined ? { row: Number(row), column: Number(cell.dataset.column) } : null;
}

/** A sheet or table file as a grid of addressed cells: click, drag or use the arrow keys to select cells to comment on. */
export function StageGrid({ label, headers, letters, rows, rowNumbers, sheet }: StageGridProps) {
  const { zoom, query, match, offerComment } = useStage();
  const factor = zoom === "fit" ? 1 : zoom;
  useShownZoom(Math.round(factor * 100));
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [selection, setSelection] = useState<CellSelection | null>(null);
  const rowHeight = Math.round(ROW_HEIGHT * factor);
  const columnCount = headers.length;

  const layout = useMemo(() => {
    const sample = rows.slice(0, 200);
    const widths = headers.map((header, column) => {
      const longest = Math.max(header.length, ...sample.map((row) => row[column]?.length ?? 0));
      return Math.round(Math.min(COLUMN_WIDTHS.max, Math.max(COLUMN_WIDTHS.min, longest * CHARACTER_WIDTH + COLUMN_WIDTHS.padding)) * factor);
    });
    const gutter = Math.round((String(rowNumbers.at(-1) ?? 0).length * CHARACTER_WIDTH + COLUMN_WIDTHS.padding) * factor);
    const offsets: number[] = [];
    let width = gutter;
    for (const column of widths) { offsets.push(width); width += column; }
    const numeric = headers.map((_, column) => {
      const filled = sample.map((row) => row[column]?.trim() ?? "").filter(Boolean);
      return filled.length > 0 && filled.every(isTableNumber);
    });
    return { widths, gutter, offsets, width, numeric };
  }, [headers, rows, rowNumbers, factor]);

  const virtualizer = useVirtualizer({
    count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => rowHeight, overscan: 8,
    scrollMargin: rowHeight, scrollPaddingStart: rowHeight, initialRect: { width: 800, height: 600 },
  });
  useEffect(() => { virtualizer.measure(); }, [rowHeight, virtualizer]);

  const reveal = useCallback((point: CellPoint, align: "auto" | "center") => {
    virtualizer.scrollToIndex(point.row, { align });
    const element = scroller.current;
    if (!element) return;
    const left = layout.offsets[point.column] ?? 0, right = left + (layout.widths[point.column] ?? 0);
    if (left - layout.gutter < element.scrollLeft) element.scrollLeft = left - layout.gutter;
    else if (right > element.scrollLeft + element.clientWidth) element.scrollLeft = right - element.clientWidth;
  }, [virtualizer, layout]);

  const needle = foldForFind(query);
  const searching = needle.trim() !== "";
  const folded = useMemo(() => (searching ? rows.map((row) => row.map(foldForFind)) : null), [rows, searching]);
  const found = useMemo(() => {
    const cells: CellPoint[] = [];
    if (!folded) return cells;
    for (let row = 0; row < folded.length && cells.length < FIND_MAX_MATCHES; row += 1) {
      const texts = folded[row]!;
      for (let column = 0; column < texts.length; column += 1) if (texts[column]!.includes(needle)) cells.push({ row, column });
    }
    return cells;
  }, [folded, needle]);
  useStageMatches(found.length);
  const foundCells = useMemo(() => new Set(found.map((point) => point.row * columnCount + point.column)), [found, columnCount]);
  const active = found[match] ?? null;
  useEffect(() => { if (active) reveal(active, "center"); }, [active, reveal]);

  const place = useCallback((cells: CellSelection) => {
    const range = cellRangeLabel(cellBox(cells.anchor, cells.focus), { letters, rowNumbers });
    const where = range.includes(":") ? t("stage.place.cells", { cells: range }) : t("stage.place.cell", { cell: range });
    return sheet ? t("stage.place.sheet", { sheet, place: where }) : where;
  }, [letters, rowNumbers, sheet]);

  const offer = useCallback((cells: CellSelection | null) => {
    if (!cells) { offerComment(null); return; }
    const cell = scroller.current?.querySelector(`[data-row="${cells.focus.row}"] > [data-column="${cells.focus.column}"]`);
    const rect = cell?.getBoundingClientRect();
    offerComment(rect ? {
      place: place(cells), text: cellRangeText(cellBox(cells.anchor, cells.focus), rows),
      anchor: { left: rect.left, top: rect.top, bottom: rect.bottom }, clear: () => setSelection(null),
    } : null);
  }, [offerComment, place, rows]);
  useEffect(() => {
    const timer = setTimeout(() => offer(selection), selection ? SETTLE_MS : 0);
    return () => clearTimeout(timer);
  }, [selection, offer]);
  useEffect(() => () => offerComment(null), [offerComment]);
  const scrollFrame = useRef(0);
  const onScroll = () => {
    if (!selection) return;
    cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => offer(selection));
  };

  const select = (focus: CellPoint, extend: boolean) => setSelection((current) => ({ anchor: extend && current ? current.anchor : focus, focus }));
  const onPointerDown = (event: PointerEvent) => {
    const point = event.button === 0 ? pointOf(event.target) : null;
    if (!point) return;
    dragging.current = true;
    select(point, event.shiftKey);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging.current) return;
    if (event.buttons !== 1) { dragging.current = false; return; }
    const point = pointOf(event.target);
    if (point && (point.row !== selection?.focus.row || point.column !== selection.focus.column)) select(point, true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || !rows.length || !columnCount) return;
    const from = selection?.focus ?? { row: 0, column: 0 };
    const page = Math.max(1, Math.floor((scroller.current?.clientHeight ?? rowHeight) / rowHeight) - 2);
    const command = event.metaKey || event.ctrlKey;
    let next: CellPoint | null = null;
    if (event.key === "Escape" && selection) {
      event.preventDefault();
      setSelection(null);
      return;
    }
    if (event.key === "Enter" && selection) {
      const link = firstLink(rows[selection.focus.row]?.[selection.focus.column] ?? "");
      if (link) { event.preventDefault(); void openExternalLink(link); }
      return;
    }
    if (command && event.key.toLowerCase() === "a") {
      event.preventDefault();
      setSelection({ anchor: { row: 0, column: 0 }, focus: { row: rows.length - 1, column: columnCount - 1 } });
      return;
    }
    if (event.key === "ArrowUp") next = { row: from.row - 1, column: from.column };
    else if (event.key === "ArrowDown") next = { row: from.row + 1, column: from.column };
    else if (event.key === "ArrowLeft") next = { row: from.row, column: from.column - 1 };
    else if (event.key === "ArrowRight") next = { row: from.row, column: from.column + 1 };
    else if (event.key === "PageUp") next = { row: from.row - page, column: from.column };
    else if (event.key === "PageDown") next = { row: from.row + page, column: from.column };
    else if (event.key === "Home") next = { row: command ? 0 : from.row, column: 0 };
    else if (event.key === "End") next = { row: command ? rows.length - 1 : from.row, column: columnCount - 1 };
    if (!next) return;
    event.preventDefault();
    const focus = selection
      ? { row: Math.min(rows.length - 1, Math.max(0, next.row)), column: Math.min(columnCount - 1, Math.max(0, next.column)) }
      : from;
    select(focus, event.shiftKey);
    reveal(focus, "auto");
  };

  const box = selection && cellBox(selection.anchor, selection.focus);
  const onCopy = (event: ClipboardEvent) => {
    if (!box) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", cellRangeText(box, rows));
  };
  const cellId = (point: CellPoint) => `${id}-${point.row}-${point.column}`;
  const edge = "border-b border-e border-hairline/40";
  return <div ref={scroller} role="grid" tabIndex={0} aria-label={label} aria-rowcount={rows.length + 1} aria-colcount={columnCount + 1} aria-multiselectable="true"
    aria-activedescendant={selection ? cellId(selection.focus) : undefined}
    onKeyDown={onKeyDown} onCopy={onCopy} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { dragging.current = false; }} onScroll={onScroll}
    onClick={(event) => { if (event.shiftKey) event.preventDefault(); }}
    className="min-h-0 flex-1 cursor-cell overflow-auto bg-panel text-ink tabular-nums select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60"
    style={{ fontSize: FONT_SIZE * factor }}>
    <div className="relative" style={{ width: layout.width, height: rowHeight + virtualizer.getTotalSize() }}>
      <div role="row" aria-rowindex={1} className="sticky top-0 z-20 flex bg-raised font-medium text-ink-secondary" style={{ height: rowHeight, width: layout.width }}>
        <div role="columnheader" aria-label={t("document.row")} className={cn("sticky left-0 z-10 shrink-0 bg-raised", edge)} style={{ width: layout.gutter }} />
        {headers.map((header, column) => <div key={column} role="columnheader" aria-colindex={column + 2} title={header}
          className={cn("flex shrink-0 items-center px-2", edge, layout.numeric[column] && "justify-end")} style={{ width: layout.widths[column] }}>
          <span dir="auto" className="truncate">{header}</span>
        </div>)}
      </div>
      {virtualizer.getVirtualItems().map((item) => {
        const row = item.index;
        const cells = rows[row]!;
        return <div key={item.key} role="row" aria-rowindex={row + 2} data-row={row} className="absolute left-0 flex" style={{ top: item.start, height: rowHeight, width: layout.width }}>
          <div role="rowheader" className={cn("sticky left-0 z-10 flex shrink-0 items-center justify-end bg-raised px-2 text-ink-tertiary", edge)} style={{ width: layout.gutter }}>{rowNumbers[row]}</div>
          {headers.map((_, column) => {
            const inBox = box !== null && row >= box.top && row <= box.bottom && column >= box.left && column <= box.right;
            const focused = selection?.focus.row === row && selection.focus.column === column;
            const isFound = foundCells.has(row * columnCount + column);
            const isActive = active?.row === row && active.column === column;
            return <div key={column} id={cellId({ row, column })} role="gridcell" aria-colindex={column + 2} aria-selected={inBox} data-column={column}
              data-found={isActive ? "active" : isFound ? "" : undefined}
              className={cn("flex shrink-0 items-center px-2", edge, layout.numeric[column] && "justify-end",
                isActive ? "bg-warning/60" : isFound ? "bg-warning/25" : inBox && "bg-accent/15",
                focused && "outline-2 -outline-offset-2 outline-accent")}
              style={{ width: layout.widths[column] }}>
              <span dir="auto" className="truncate"><LinkedText text={cells[column] ?? ""} focusable={false} /></span>
            </div>;
          })}
        </div>;
      })}
    </div>
  </div>;
}
