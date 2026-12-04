import { describe, expect, it } from "vitest";

import { readWorkbook, WORKBOOK_LIMITS } from "./workbook";
import { claimInflatedSize, tinyWorkbook } from "@/testing/document-fixtures";

describe("readWorkbook", () => {
  it("reads every sheet with spreadsheet letters, row numbers and the file's formatted values", () => {
    const book = readWorkbook(tinyWorkbook({
      Sales: [["Region", "Total"], ["North", 1200], [], ["South", { t: "n", v: 0.25, z: "0%" }]],
      Notes: [["ok", true]],
    }));
    expect(book.totalSheets).toBe(2);
    expect(book.sheets.map((sheet) => sheet.name)).toEqual(["Sales", "Notes"]);
    const sales = book.sheets[0]!;
    expect(sales.columns).toEqual(["A", "B"]);
    expect(sales.rows).toEqual([["Region", "Total"], ["North", "1200"], ["South", "25%"]]);
    expect(sales.rowNumbers).toEqual([1, 2, 4]);
    expect(book.sheets[1]!.rows).toEqual([["ok", "TRUE"]]);
  });

  it("shows a formula's last saved value and never evaluates one", () => {
    const sheet = readWorkbook(tinyWorkbook({
      S: [[1, 2, { t: "n", f: "A1+B1", v: 99 }, { t: "n", f: "A1+B1" }, { t: "s", f: "WEBSERVICE(\"https://x.invalid\")", v: "cached" }]],
    })).sheets[0]!;
    expect(sheet.rows).toEqual([["1", "2", "99", "", "cached"]]);
  });

  it("marks hidden sheets", () => {
    const book = readWorkbook(tinyWorkbook({ Visible: [["a"]], Secret: [["b"]] }, "xlsx", ["Secret"]));
    expect(book.sheets.map((sheet) => sheet.hidden)).toEqual([false, true]);
  });

  it.each(["xls", "ods"] as const)("reads .%s too", (type) => {
    expect(readWorkbook(tinyWorkbook({ S: [["x", 2]] }, type)).sheets[0]!.rows).toEqual([["x", "2"]]);
  });

  it("cuts rows, columns and sheets to the limits and says so", () => {
    const wide = Array.from({ length: 6 }, (_, index) => `c${index}`);
    const book = readWorkbook(tinyWorkbook({
      One: [wide, wide, wide, wide, wide],
      Two: [["a"]],
      Three: [["b"]],
    }), { ...WORKBOOK_LIMITS, rows: 3, columns: 4, sheets: 2 });
    expect(book.totalSheets).toBe(3);
    expect(book.sheets).toHaveLength(2);
    const one = book.sheets[0]!;
    expect(one.columns).toEqual(["A", "B", "C", "D"]);
    expect(one.rows).toHaveLength(3);
    expect(one).toMatchObject({ rowsCut: true, columnsCut: true, totalRows: 5, totalColumns: 6 });
  });

  it("names but does not read a sheet past the cell budget, and still reads a small one after it", () => {
    const book = readWorkbook(tinyWorkbook({ Big: Array.from({ length: 10 }, () => [1, 2, 3]), Small: [["s"]] }), { ...WORKBOOK_LIMITS, cells: 5 });
    expect(book.sheets[0]).toMatchObject({ name: "Big", tooBig: true, rows: [] });
    expect(book.sheets[1]).toMatchObject({ name: "Small", tooBig: false, rows: [["s"]] });
  });

  it("refuses a zip bomb and a file that is not a workbook", () => {
    expect(() => readWorkbook(claimInflatedSize(tinyWorkbook({ S: [["x"]] }), 0x7fffffff))).toThrow(expect.objectContaining({ problem: "size" }));
    expect(() => readWorkbook(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toThrow(expect.objectContaining({ problem: "format" }));
  });
});
