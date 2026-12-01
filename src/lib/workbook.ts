import { read, utils, type CellObject, type WorkBook } from "xlsx";

import {
  assertZipWithinLimits, DocumentPreviewError, SHEET_MAX_COLUMNS, SHEET_MAX_ROWS, WORKBOOK_MAX_CELLS, WORKBOOK_MAX_SHEETS,
} from "./document-preview";

export interface WorkbookSheet {
  name: string;
  hidden: boolean;
  /** Spreadsheet letters of the columns shown. */
  columns: string[];
  /** Non-empty rows only, each paired with its 1-based row number in `rowNumbers`. */
  rows: string[][];
  rowNumbers: number[];
  totalRows: number;
  totalColumns: number;
  rowsCut: boolean;
  columnsCut: boolean;
  /** Over the workbook's cell budget: listed, not read. */
  tooBig: boolean;
}

export interface WorkbookPreview { sheets: WorkbookSheet[]; totalSheets: number }

export const WORKBOOK_LIMITS = { rows: SHEET_MAX_ROWS, columns: SHEET_MAX_COLUMNS, sheets: WORKBOOK_MAX_SHEETS, cells: WORKBOOK_MAX_CELLS };

function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export function cellText(cell: CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return cell?.w ?? "";
  if (cell.w !== undefined) return cell.w;
  if (cell.t === "b") return cell.v ? "TRUE" : "FALSE";
  return String(cell.v);
}

/** Security: a workbook is untrusted. Only the values the file last saved are read: formulas are never evaluated and
 * macros never loaded. Every sheet is cut to the row and column limits, and sheets past the cell budget are named but
 * not read. */
export function readWorkbook(bytes: Uint8Array, limits = WORKBOOK_LIMITS): WorkbookPreview {
  if (isZip(bytes)) assertZipWithinLimits(bytes);
  let book: WorkBook;
  try {
    book = read(bytes, {
      type: "array", dense: true, sheetRows: limits.rows, cellFormula: false, cellHTML: false, cellStyles: false,
      cellDates: false, cellNF: false, bookVBA: false, bookFiles: false, bookDeps: false, sheetStubs: false, WTF: false,
    });
  } catch {
    throw new DocumentPreviewError("format");
  }
  const names = book.SheetNames.slice(0, limits.sheets);
  let cells = 0;
  const sheets = names.map((name, index): WorkbookSheet => {
    const sheet = book.Sheets[name];
    const hidden = Boolean(book.Workbook?.Sheets?.[index]?.Hidden);
    const empty = { name, hidden, columns: [], rows: [], rowNumbers: [], totalRows: 0, totalColumns: 0, rowsCut: false, columnsCut: false, tooBig: false };
    const ref = sheet?.["!ref"];
    if (!sheet || !ref) return empty;
    const range = utils.decode_range(ref);
    const full = utils.decode_range(sheet["!fullref"] ?? ref);
    const lastColumn = Math.min(range.e.c, range.s.c + limits.columns - 1);
    const width = lastColumn - range.s.c + 1;
    const totals = { totalRows: full.e.r + 1, totalColumns: full.e.c - full.s.c + 1, rowsCut: full.e.r > range.e.r, columnsCut: lastColumn < range.e.c };
    const sheetCells = width * (range.e.r - range.s.r + 1);
    if (cells + sheetCells > limits.cells) return { ...empty, ...totals, tooBig: true };
    cells += sheetCells;
    const data = (sheet["!data"] ?? []) as (CellObject | undefined)[][];
    const rows: string[][] = [];
    const rowNumbers: number[] = [];
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      const source = data[r];
      if (!source) continue;
      const row = Array.from({ length: width }, (_, offset) => cellText(source[range.s.c + offset]));
      if (row.every((text) => text === "")) continue;
      rows.push(row);
      rowNumbers.push(r + 1);
    }
    const columns = Array.from({ length: width }, (_, offset) => utils.encode_col(range.s.c + offset));
    return { ...empty, ...totals, columns, rows, rowNumbers };
  });
  return { sheets, totalSheets: book.SheetNames.length };
}
