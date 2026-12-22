import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, Check, ChevronDown, Copy, Download, FileSpreadsheet, FileText, Maximize2, Search, WrapText } from "lucide-react";
import { useScrollEdges } from "@/hooks/use-scroll-edges";
import { isTableNumber, tableCsv, tableHtml, tableMarkdown, tableRowOrder, tableTsv, type TableSort } from "@/lib/table-data";
import { t } from "@/lib/i18n";
import { copyFormatted, copyText, type CopyFeedback, type CopyResult } from "@/lib/copy-text";
import { saveBlob } from "@/lib/save-blob";
import { columnMinimums, fitsColumns } from "@/lib/table-fit";
import { cn } from "@/lib/cn";
import { useAdvancedMode } from "@/lib/interface-mode";
import { ScrollArrows, scrollFade } from "./ScrollRow";
import { SidebarPopoverMenu } from "./SidebarPopoverMenu";
import { ZoomStage } from "./ZoomStage";

export interface TableCell { text: string; content?: ReactNode; align?: TableAlign; vAlign?: "top" | "middle" | "bottom" }
export type TableAlign = "left" | "center" | "right" | "start" | "end";
export interface TableColumn extends TableCell { width?: number }
export interface RichTableProps {
  columns: TableColumn[];
  rows: TableCell[][];
  name?: string;
  direction?: "rtl" | "ltr";
  headless?: boolean;
  /** Simple mode draws a reply's table as a card; a table inside a card of its own (a widget) opts out. */
  card?: boolean;
}

const SMALL_TABLE_ROWS = 8;
const COPY_STATE_MS = 2500;
const STAGE_MAX_ZOOM = 4;

type CopyFormat = "formatted" | "markdown" | "csv";

function TableAction({ label, icon, pressed, onClick, className }: { label: string; icon: ReactNode; pressed?: boolean; onClick: () => void; className?: string }) {
  return <button type="button" className={cn("table-action", className)} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>{icon}</button>;
}

/** Copies the table as it looks; the small arrow beside it offers the other formats. */
function TableCopyActions({ state, onCopy, className }: { state: CopyFeedback; onCopy: (format: CopyFormat) => void; className?: string }) {
  return (
    <span className="flex items-center">
      <TableAction label={t("table.copyPlain")} icon={state === "copied" ? <Check size={14} /> : <Copy size={14} />} onClick={() => onCopy("formatted")} className={className} />
      <SidebarPopoverMenu ariaLabel={t("table.copyFormats")} triggerTitle={t("table.copyFormats")} placement="above" align="end" triggerClassName="flex" items={[
        { key: "formatted", label: t("table.copyFormatted"), icon: <Copy size={14} aria-hidden="true" />, onSelect: () => onCopy("formatted") },
        { key: "markdown", label: t("table.copyMarkdown"), icon: <FileText size={14} aria-hidden="true" />, onSelect: () => onCopy("markdown") },
        { key: "csv", label: t("table.copyCsv"), icon: <FileSpreadsheet size={14} aria-hidden="true" />, onSelect: () => onCopy("csv") },
      ]} renderTrigger={() => <span className={cn("table-action !w-4 !min-w-4 touch:!min-w-6", className)}><ChevronDown size={11} aria-hidden="true" /></span>} />
    </span>
  );
}

export function RichTable({ columns, rows, name = t("table.title"), direction = "ltr", headless = false, card: asCard = true }: RichTableProps) {
  const simple = !useAdvancedMode();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [sort, setSort] = useState<TableSort>(null);
  const [wrap, setWrap] = useState(true);
  const [open, setOpen] = useState(false);
  const [fits, setFits] = useState(true);
  const [copyState, setCopyState] = useState<CopyFeedback>("idle");
  const headers = useMemo(() => columns.map((column) => column.text), [columns]);
  const values = useMemo(() => rows.map((row) => row.map((cell) => cell.text)), [rows]);
  const order = useMemo(() => tableRowOrder(values, deferredQuery, sort), [values, deferredQuery, sort]);
  useEffect(() => {
    if (copyState === "idle") return;
    const timer = setTimeout(() => setCopyState("idle"), COPY_STATE_MS);
    return () => clearTimeout(timer);
  }, [copyState]);
  const shown = () => order.map((index) => values[index]!);
  const copy = async (format: CopyFormat) => {
    const writers: Record<CopyFormat, () => Promise<CopyResult>> = {
      formatted: () => copyFormatted({ html: tableHtml(headers, shown()), text: tableTsv(headers, shown()) }),
      markdown: () => copyText(tableMarkdown(headers, shown())),
      csv: () => copyText(tableCsv(headers, shown())),
    };
    const result = await writers[format]();
    if (result !== "empty") setCopyState(result);
  };
  const download = () => saveBlob(
    new Blob(["\uFEFF", tableCsv(headers, shown())], { type: "text/csv;charset=utf-8" }),
    `${name.replace(/\.(csv|tsv)$/i, "").replace(/[\\/:*?"<>|]/g, "_").slice(0, 150) || "table"}.csv`,
  );
  const sortBy = (column: number) => setSort(sort?.column !== column ? { column, descending: false } : !sort.descending ? { column, descending: true } : null);

  const small = rows.length <= SMALL_TABLE_ROWS;
  const table = { columns, rows, order, name, wrap, sort, direction, headless, onSort: sortBy };
  const count = <span role="status" className="shrink-0 tabular-nums">{t("table.count", { shown: order.length.toLocaleString(), total: rows.length.toLocaleString(), columns: columns.length })}</span>;
  const copyMessage = copyState !== "idle" && t(copyState === "failed" ? "table.copyFailed" : "table.copied");
  const copyStatus = (className?: string) => copyMessage && <span role={copyState === "failed" ? "alert" : "status"} className={className}>{copyMessage}</span>;
  const search = (className: string) => (
    <label className={className}>
      <Search size={13} aria-hidden="true" />
      <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("table.search")}
        placeholder={t("table.search")} className="w-full min-w-0 bg-transparent py-1 text-sm text-ink outline-none placeholder:text-ink-tertiary focus-visible:ring-1 focus-visible:ring-accent" />
    </label>
  );
  const wrapAction = <TableAction label={t("table.wrap")} icon={<WrapText size={14} />} pressed={wrap} onClick={() => setWrap(!wrap)} />;
  const actions = (className?: string) => <>
    <TableCopyActions state={copyState} onCopy={(format) => void copy(format)} className={className} />
    <TableAction label={t("table.download")} icon={<Download size={14} />} onClick={download} className={className} />
  </>;
  const expandAction = (className?: string) => <TableAction label={t("table.expand")} icon={<Maximize2 size={14} />} onClick={() => setOpen(true)} className={className} />;

  const surface = simple && asCard ? (
    <div data-table-card className="group/table chat-card relative w-full overflow-hidden text-ink touch:pt-11" dir="ltr">
      <div className="table-plate absolute end-1.5 top-1.5 z-20 flex items-center gap-0.5 rounded-full bg-composer p-0.5 opacity-0 ring-[0.5px] ring-line transition-opacity focus-within:opacity-100 group-hover/table:opacity-100 has-[[aria-expanded=true]]:opacity-100 touch:end-1 touch:top-0 touch:bg-transparent touch:p-0 touch:opacity-100 touch:ring-0">
        {actions("!rounded-full")}
        {!fits && expandAction("!rounded-full")}
      </div>
      {!small && (
        <div className="flex items-center gap-2 px-4 pt-2 pb-1.5 text-sm text-ink-tertiary">
          {search("flex min-w-24 flex-1 items-center gap-2")}
          {count}
        </div>
      )}
      <TableViewport {...table} look="card" onFit={setFits} />
      {copyStatus("sr-only")}
    </div>
  ) : (
    <div className={cn("rich-table w-fit min-w-[min(100%,var(--chat-prose-max))] max-w-full overflow-hidden rounded-xl border border-hairline/50 text-ink", simple ? "bg-composer" : "bg-panel")} dir="ltr">
      {!small && <div className="flex flex-wrap items-center gap-1 border-b border-hairline/40 px-2 py-1.5">
        {search("flex min-w-24 flex-1 items-center gap-2 px-1 text-ink-secondary")}
        {wrapAction}{actions()}{expandAction()}
      </div>}
      <TableViewport {...table} look={simple ? "quiet" : "panel"} />
      <footer className={small
        ? "flex items-center justify-end gap-0.5 border-t border-hairline/30 px-1.5 py-1 text-xs text-ink-tertiary"
        : "flex flex-wrap items-center justify-between gap-2 border-t border-hairline/40 px-3 py-2 text-xs text-ink-secondary"}>
        {!small && count}
        {copyStatus(small ? "me-auto ps-1.5" : undefined)}
        {small && <>{actions()}{expandAction()}</>}
      </footer>
    </div>
  );
  return <>
    <div className="chat-table">{surface}</div>
    {open && (
      <ZoomStage label={name} scrollable max={STAGE_MAX_ZOOM} onClose={() => setOpen(false)} className="flex w-full max-w-350 flex-col overflow-hidden p-2 text-ink">
        <div className="flex shrink-0 flex-wrap items-center gap-1 px-2 pb-2 text-sm text-ink-tertiary" dir="ltr">
          {search("flex min-w-24 flex-1 items-center gap-2")}
          {count}
          {wrapAction}{actions()}
          {copyStatus("sr-only")}
        </div>
        <TableViewport {...table} look="card" fill />
      </ZoomStage>
    )}
  </>;
}

/** "panel" is Advanced's table, "quiet" the one inside a widget (no header fill, a faint zebra), "card" the table on a
 * card: header names are the sort buttons, rows are split by hairlines, and nothing else is drawn. */
type TableLook = "panel" | "quiet" | "card";
const VIEWPORT_MAX_HEIGHT = 400;

function TableViewport({ columns, rows, order, name, wrap, sort, onSort, direction, headless = false, look, fill = false, onFit }: Omit<RichTableProps, "card"> & {
  order: number[]; wrap: boolean; sort: TableSort; onSort: (column: number) => void; look: TableLook;
  /** Takes the height its parent gives instead of stopping at its own. */
  fill?: boolean;
  onFit?: (fits: boolean) => void;
}) {
  const card = look === "card";
  const scroll = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLTableSectionElement>(null);
  const [headingHeight, setHeadingHeight] = useState(40);
  useEffect(() => {
    const head = heading.current;
    if (!head) return;
    const observer = new ResizeObserver(() => setHeadingHeight(head.offsetHeight));
    observer.observe(head);
    return () => observer.disconnect();
  }, []);
  const virtual = order.length > 80;
  const minimums = useMemo(() => columnMinimums(columns.map((column) => column.text), rows.map((row) => row.map((cell) => cell.text))), [columns, rows]);
  const [available, setAvailable] = useState<number | null>(null);
  useEffect(() => {
    const element = scroll.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setAvailable(element.clientWidth || null));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const fit = fitsColumns({ wrap, virtual, minimums, available });
  useEffect(() => { onFit?.(fit); }, [fit, onFit]);
  const edges = useScrollEdges(scroll);
  const widths = useMemo(() => columns.map((column, index) => column.width ?? Math.min(320, Math.max(140,
    Math.max(column.text.length, ...rows.slice(0, 100).map((row) => Math.min(40, row[index]?.text.length ?? 0))) * 7 + 40,
  ))), [columns, rows]);
  const numeric = useMemo(() => columns.map((_, index) => {
    const nonempty = rows.slice(0, 200).map((row) => row[index]?.text.trim() ?? "").filter(Boolean);
    return nonempty.length > 0 && nonempty.every(isTableNumber);
  }), [columns, rows]);
  const virtualizer = useVirtualizer({ count: order.length, getScrollElement: () => scroll.current, estimateSize: () => 42,
    getItemKey: (index) => order[index]!, overscan: 6, enabled: virtual, initialRect: { width: 800, height: 400 }, scrollMargin: headingHeight });
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [order]);
  useEffect(() => { virtualizer.measure(); }, [wrap, widths, virtualizer]);
  const items = virtual ? virtualizer.getVirtualItems() : order.map((id, index) => ({ key: id, index, start: 0, end: 0 }));
  const before = virtual && items.length ? Math.max(0, items[0]!.start - headingHeight) : 0;
  const after = virtual && items.length ? Math.max(0, virtualizer.getTotalSize() - items.at(-1)!.end + headingHeight) : 0;
  const alignment = (column: TableColumn, index: number) => column.align ?? (numeric[index] || direction === "rtl" ? "right" : "left");
  const sortLabel = (column: TableColumn, index: number) => t("table.sort", { column: column.text || index + 1 });
  const header = (column: TableColumn, index: number) => column.content ?? (column.text || t("table.column", { number: index + 1 }));
  const arrow = (index: number, className?: string) => sort?.column === index && sort.descending ? <ArrowDown size={12} className={className} /> : <ArrowUp size={12} className={cn(className, sort?.column !== index && !card && "opacity-35")} />;
  return <div className={cn("group/scroll relative", fill && "flex min-h-0 flex-col")}>
    <div ref={scroll} tabIndex={0} role="region" aria-label={name}
      className={cn("overflow-auto overscroll-x-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60", scrollFade(edges))}
      style={{ maxHeight: !fill && (virtual || !wrap) ? VIEWPORT_MAX_HEIGHT : undefined }} data-fit={fit || undefined}>
      <table dir={direction} aria-label={name} aria-rowcount={order.length + 1} className={cn("w-full border-separate border-spacing-0 text-lg", fit ? "table-auto" : "table-fixed", card && "leading-5")} style={fit ? undefined : { minWidth: widths.reduce((a, b) => a + b, 0) }}>
        {!fit && <colgroup>{widths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>}
        <thead ref={heading} hidden={headless} className={cn("sticky top-0 z-10", look === "panel" ? "bg-raised" : "bg-composer")}><tr aria-rowindex={1}>
          {columns.map((column, index) => <th key={index} scope="col" aria-sort={sort?.column === index ? sort.descending ? "descending" : "ascending" : "none"}
            className={card ? "px-4 py-2.5 align-bottom font-semibold" : "h-10 border-b border-hairline/60 px-3 py-2 font-medium"} style={{ textAlign: alignment(column, index) }}>
            <div className="break-words [overflow-wrap:anywhere]" style={fit ? { minWidth: minimums[index] } : undefined}>
              {card ? (
                <button type="button" className="group/th inline-flex max-w-full items-center gap-1 text-start font-semibold [text-align:inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60" aria-label={sortLabel(column, index)} title={sortLabel(column, index)} onClick={() => onSort(index)}>
                  <span dir="auto">{header(column, index)}</span>
                  {arrow(index, cn("shrink-0 text-ink-tertiary transition-opacity", sort?.column === index ? "opacity-100" : "opacity-0 group-hover/th:opacity-100 group-focus-within/th:opacity-100 touch:opacity-100"))}
                </button>
              ) : <>
                <span dir="auto">{header(column, index)}</span>
                <button type="button" className="table-action ms-1 inline-flex align-middle" aria-label={sortLabel(column, index)} title={sortLabel(column, index)} onClick={() => onSort(index)}>{arrow(index)}</button>
              </>}
            </div>
          </th>)}
        </tr></thead>
        <tbody>
          {before > 0 && <tr aria-hidden="true"><td colSpan={columns.length} style={{ height: before, padding: 0 }} /></tr>}
          {items.map((item) => <tr key={item.key} data-index={item.index} ref={virtual ? virtualizer.measureElement : undefined} aria-rowindex={item.index + 2}
            className={card ? undefined : item.index % 2 ? cn(look === "quiet" ? "bg-fill-subtle" : "bg-inset/35", "hover:bg-raised/70") : "hover:bg-raised/70"}>
            {columns.map((column, index) => {
              const cell = rows[order[item.index]!]![index];
              return <td key={index} className={card ? "border-t-[0.5px] border-line px-4 py-2.5 align-top tabular-nums" : "border-b border-hairline/20 px-3 py-2.5 align-top tabular-nums"} style={{ textAlign: cell?.align ?? alignment(column, index), verticalAlign: cell?.vAlign }}>
                <div dir="auto" title={!wrap ? cell?.text : undefined} className={wrap ? "whitespace-pre-wrap break-words [overflow-wrap:anywhere]" : "truncate"}>{cell?.content ?? cell?.text}</div>
              </td>;
            })}
          </tr>)}
          {after > 0 && <tr aria-hidden="true"><td colSpan={columns.length} style={{ height: after, padding: 0 }} /></tr>}
        </tbody>
      </table>
      {order.length === 0 && <p className="p-8 text-center text-lg text-ink-secondary">{t(rows.length ? "table.noResults" : "table.empty")}</p>}
    </div>
    <ScrollArrows scroller={scroll} edges={edges} />
  </div>;
}
