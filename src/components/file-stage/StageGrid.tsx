import { useCallback, useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

import { StageGridBar } from "./StageGridBar";
import { useStage, useStageJump, useStageMatches, useStageZoom, type StageTarget } from "./stage-context";
import { LinkedText } from "../LinkedText";
import { openExternalLink } from "@/lib/app-links";
import { cn } from "@/lib/cn";
import { cellBox, cellRangeLabel, cellRangeText, type CellBox, type CellPoint } from "@/lib/file-quote";
import { FIND_MAX_MATCHES, foldForFind } from "@/lib/find-in-text";
import { t } from "@/lib/i18n";
import { isTableNumber } from "@/lib/table-data";
import { firstLink } from "@/lib/text-links";

export interface StageGridProps {
  label: string;
  /** Each column's spreadsheet letter, which a comment names a cell by. */
  letters: readonly string[];
  /** The file's first row, when it names the columns: it stays in view as row 1 in place of the letters. */
  names?: readonly string[];
  /** The rows below the names. */
  rows: readonly (readonly string[])[];
  rowNumbers: readonly number[];
  /** Named in a comment when the file has more than one sheet. */
  sheet?: string;
  /** What the reader should know about the values, such as rows left out. */
  notes?: readonly string[];
}

const ROW_HEIGHT = 28;
const FONT_SIZE = 12.5;
const CHARACTER_WIDTH = 7;
const COLUMN_WIDTHS = { min: 56, max: 360, padding: 16 };
const GUTTER_MIN = 40;
const EDGE_SCROLL_PX = 32;
const SETTLE_MS = 150;

/** How far a drag at `at` scrolls each frame: nothing away from the edges, faster the closer it gets. */
const pull = (at: number, start: number, end: number): number => {
  const before = start + EDGE_SCROLL_PX - at, after = at - (end - EDGE_SCROLL_PX);
  if (before > 0) return -Math.min(EDGE_SCROLL_PX, before) / 2;
  return after > 0 ? Math.min(EDGE_SCROLL_PX, after) / 2 : 0;
};

/** The part of `box` that is drawn, as one rectangle. */
function boxRects(grid: HTMLElement | null, box: CellBox): DOMRect[] {
  const drawn = [...grid?.querySelectorAll<HTMLElement>("[data-row]") ?? []].filter((row) => Number(row.dataset.row) >= box.top && Number(row.dataset.row) <= box.bottom);
  const corner = (row: HTMLElement | undefined, column: number) => row?.querySelector(`[data-column="${column}"]`)?.getBoundingClientRect();
  const first = corner(drawn[0], box.left), last = corner(drawn.at(-1), box.right);
  return first && last ? [new DOMRect(first.left, first.top, last.right - first.left, last.bottom - first.top)] : [];
}

interface CellSelection { anchor: CellPoint; focus: CellPoint }

function pointOf(target: EventTarget | null): CellPoint | null {
  const cell = (target as Element | null)?.closest?.<HTMLElement>("[data-column]");
  const row = cell?.parentElement?.dataset.row;
  return cell && row !== undefined ? { row: Number(row), column: Number(cell.dataset.column) } : null;
}

/** A sheet or table file as a grid of addressed cells: click, drag or use the arrow keys to select cells to copy or comment on. */
export function StageGrid({ label, names, letters, rows: body, rowNumbers: bodyNumbers, sheet, notes }: StageGridProps) {
  const { query, match, offerComment } = useStage();
  const zoom = useStageZoom();
  const headers = names ?? letters;
  /** Rows above the scrolled ones that hold cells: the names. */
  const pinned = names ? 1 : 0;
  const rows = useMemo(() => names ? [names, ...body] : body, [names, body]);
  const rowNumbers = useMemo(() => names ? [1, ...bodyNumbers] : bodyNumbers, [names, bodyNumbers]);
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [selection, setSelection] = useState<CellSelection | null>(null);
  const rowHeight = Math.round(ROW_HEIGHT * zoom);
  const columnCount = headers.length;

  const layout = useMemo(() => {
    const sample = body.slice(0, 200);
    const widths = headers.map((header, column) => {
      const longest = Math.max(header.length, ...sample.map((row) => row[column]?.length ?? 0));
      return Math.round(Math.min(COLUMN_WIDTHS.max, Math.max(COLUMN_WIDTHS.min, longest * CHARACTER_WIDTH + COLUMN_WIDTHS.padding)) * zoom);
    });
    const gutter = Math.round(Math.max(GUTTER_MIN, String(rowNumbers.at(-1) ?? 0).length * CHARACTER_WIDTH + COLUMN_WIDTHS.padding) * zoom);
    const offsets: number[] = [];
    let width = gutter;
    for (const column of widths) { offsets.push(width); width += column; }
    const numeric = headers.map((_, column) => {
      const filled = sample.map((row) => row[column]?.trim() ?? "").filter(Boolean);
      return filled.length > 0 && filled.every(isTableNumber);
    });
    return { widths, gutter, offsets, width, numeric };
  }, [headers, body, rowNumbers, zoom]);

  const virtualizer = useVirtualizer({
    count: body.length, getScrollElement: () => scroller.current, estimateSize: () => rowHeight, overscan: 8,
    scrollMargin: rowHeight, scrollPaddingStart: rowHeight, initialRect: { width: 800, height: 600 },
  });
  useEffect(() => { virtualizer.measure(); }, [rowHeight, virtualizer]);

  const reveal = useCallback((point: CellPoint, align: "auto" | "center") => {
    if (point.row >= pinned) virtualizer.scrollToIndex(point.row - pinned, { align });
    const element = scroller.current;
    if (!element) return;
    const left = layout.offsets[point.column] ?? 0, right = left + (layout.widths[point.column] ?? 0);
    if (left - layout.gutter < element.scrollLeft) element.scrollLeft = left - layout.gutter;
    else if (right > element.scrollLeft + element.clientWidth) element.scrollLeft = right - element.clientWidth;
  }, [virtualizer, layout, pinned]);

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

  const target = useMemo<StageTarget | null>(() => selection && {
    place: place(selection), text: cellRangeText(cellBox(selection.anchor, selection.focus), rows),
    rects: () => boxRects(scroller.current, cellBox(selection.anchor, selection.focus)), spot: { cells: { sheet, ...selection } }, clear: () => setSelection(null),
  }, [selection, place, rows, sheet]);
  useStageJump(({ spot: { cells } }) => {
    if (cells && cells.sheet !== sheet) return null;
    if (cells) reveal(cells.anchor, "center");
    return { rects: () => cells ? boxRects(scroller.current, cellBox(cells.anchor, cells.focus)) : [] };
  });
  useEffect(() => {
    const timer = setTimeout(() => offerComment(target), target ? SETTLE_MS : 0);
    return () => clearTimeout(timer);
  }, [target, offerComment]);
  useEffect(() => () => offerComment(null), [offerComment]);

  const select = (focus: CellPoint, extend: boolean) => setSelection((current) => ({ anchor: extend && current ? current.anchor : focus, focus }));
  const selectRow = (row: number, extend: boolean) => setSelection((current) => ({ anchor: { row: extend && current ? current.anchor.row : row, column: 0 }, focus: { row, column: columnCount - 1 } }));
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const row = (event.target as Element).closest<HTMLElement>("[data-row-number]")?.dataset.rowNumber;
    if (row !== undefined) { selectRow(Number(row), event.shiftKey); return; }
    const point = pointOf(event.target);
    if (!point) return;
    dragging.current = true;
    select(point, event.shiftKey);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging.current) return;
    if (event.buttons !== 1) { dragging.current = false; return; }
    scrollAtEdge(event);
    const point = pointOf(event.target);
    if (point && (point.row !== selection?.focus.row || point.column !== selection.focus.column)) select(point, true);
  };
  const edgeFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(edgeFrame.current), []);
  /** Keeps the grid moving, and the selection growing, while a drag rests near an edge. */
  const scrollAtEdge = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    cancelAnimationFrame(edgeFrame.current);
    const element = scroller.current;
    if (!element || !dragging.current) return;
    const frame = element.getBoundingClientRect();
    const left = pull(clientX, frame.left + layout.gutter, frame.right), top = pull(clientY, frame.top + rowHeight, frame.bottom);
    if (!left && !top) return;
    element.scrollBy({ left, top, behavior: "instant" });
    const point = pointOf(document.elementFromPoint(clientX, clientY));
    if (point) select(point, true);
    edgeFrame.current = requestAnimationFrame(() => scrollAtEdge({ clientX, clientY }));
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
  const inBox = (row: number, column: number) => box !== null && row >= box.top && row <= box.bottom && column >= box.left && column <= box.right;
  const cellClass = (row: number, column: number) => {
    const isActive = active?.row === row && active.column === column;
    return cn(isActive ? "bg-warning/60" : foundCells.has(row * columnCount + column) ? "bg-warning/25" : inBox(row, column) && "bg-accent/15",
      selection?.focus.row === row && selection.focus.column === column && "outline-[1.5px] -outline-offset-[1.5px] outline-accent");
  };
  const cellProps = (row: number, column: number) => ({
    id: cellId({ row, column }), "aria-selected": inBox(row, column), "data-column": column,
    "data-found": active?.row === row && active.column === column ? "active" : foundCells.has(row * columnCount + column) ? "" : undefined,
  });
  const edge = "border-b-[0.5px] border-e-[0.5px] border-line";
  const gutterClass = (row: number) => cn("sticky left-0 z-10 flex shrink-0 items-center justify-end px-2 text-ink-tertiary", edge, box && row >= box.top && row <= box.bottom ? "bg-[color-mix(in_srgb,var(--color-ink)_16%,var(--color-app))]" : "bg-app");
  return <div className="stage-inset flex min-h-0 flex-1 flex-col">
    <StageGridBar address={box && cellRangeLabel(box, { letters, rowNumbers })} value={selection ? rows[selection.focus.row]?.[selection.focus.column] ?? "" : null}
      selection={target?.text ?? ""} count={body.length} notes={notes} />
    <div ref={scroller} role="grid" tabIndex={0} aria-label={label} aria-rowcount={body.length + 1} aria-colcount={columnCount + 1} aria-multiselectable="true"
      aria-activedescendant={selection ? cellId(selection.focus) : undefined}
      onKeyDown={onKeyDown} onCopy={onCopy} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { dragging.current = false; }}
      onClick={(event) => { if (event.shiftKey) event.preventDefault(); }}
      className="min-h-0 flex-1 cursor-cell overflow-auto px-3 pb-3 text-ink tabular-nums select-none focus-visible:outline-none"
      style={{ fontSize: FONT_SIZE * zoom }}>
      <div className="relative border-s-[0.5px] border-line" style={{ width: layout.width, height: rowHeight + virtualizer.getTotalSize() }}>
        <div role="row" aria-rowindex={1} data-row={names ? 0 : undefined} className="sticky top-0 z-20 flex border-t-[0.5px] border-line bg-app font-medium" style={{ height: rowHeight, width: layout.width }}>
          <div role={names ? "rowheader" : "columnheader"} aria-label={names ? undefined : t("document.row")} data-row-number={names ? 0 : undefined} className={gutterClass(names ? 0 : -1)} style={{ width: layout.gutter }}>{names && 1}</div>
          {headers.map((header, column) => <div key={column} role="columnheader" aria-colindex={column + 2} title={header} {...(names ? cellProps(0, column) : {})}
            className={cn("flex shrink-0 items-center px-2", edge, layout.numeric[column] && "justify-end", names ? cellClass(0, column) : cn("text-ink-tertiary", box && column >= box.left && column <= box.right && "bg-fill-strong"))} style={{ width: layout.widths[column] }}>
            <span dir="auto" className="truncate">{header}</span>
          </div>)}
        </div>
        {virtualizer.getVirtualItems().map((item) => {
          const row = item.index + pinned;
          const cells = rows[row]!;
          return <div key={item.key} role="row" aria-rowindex={item.index + 2} data-row={row} className="absolute left-0 flex" style={{ top: item.start, height: rowHeight, width: layout.width }}>
            <div role="rowheader" data-row-number={row} className={gutterClass(row)} style={{ width: layout.gutter }}>{rowNumbers[row]}</div>
            {letters.map((_, column) => <div key={column} role="gridcell" aria-colindex={column + 2} {...cellProps(row, column)}
              className={cn("flex shrink-0 items-center px-2 text-ink-secondary", edge, layout.numeric[column] && "justify-end", cellClass(row, column))}
              style={{ width: layout.widths[column] }}>
              <span dir="auto" className="truncate"><LinkedText text={cells[column] ?? ""} focusable={false} /></span>
            </div>)}
          </div>;
        })}
      </div>
    </div>
  </div>;
}
