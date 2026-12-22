import { describe, expect, it } from "vitest";
import { parseTableFile, tableCsv, tableDelimiter, tableHtml, tableMarkdown, tableRowOrder, tableTsv } from "./table-data";

describe("table data", () => {
  it("parses quoted CSV, embedded newlines, escaped quotes, BOM, CRLF and leading zeroes", () => {
    expect(parseTableFile('\uFEFFID,Notes\r\n001,"line one\nline two, ""quoted"""\r\n', ",")).toEqual({ headers: ["ID", "Notes"], rows: [["001", 'line one\nline two, "quoted"']] });
    expect(parseTableFile("name\tvalue\nA\t0002", "\t").rows).toEqual([["A", "0002"]]);
  });
  it("does not silently lose malformed or excessive data", () => {
    expect(() => parseTableFile('a,b\n"unclosed,b', ",")).toThrow("format");
    expect(() => parseTableFile("a,b\n1,2,3", ",")).toThrow("columns");
    expect(() => parseTableFile("a,b\n1", ",")).toThrow("columns");
    expect(() => parseTableFile("a\0", ",")).toThrow("format");
    expect(() => parseTableFile(Array(201).fill("column").join(","), ",")).toThrow("size");
    expect(() => parseTableFile("a\n" + "row\n".repeat(100_001), ",")).toThrow("size");
  });
  it("handles empty and header-only files", () => {
    expect(parseTableFile("", ",")).toEqual({ headers: [], rows: [] });
    expect(parseTableFile("A,B\n", ",")).toEqual({ headers: ["A", "B"], rows: [] });
  });
  it("searches all rows, sorts numerically, keeps empty cells last and resets to source order", () => {
    const rows = [["A", "10"], ["B", "2"], ["C", ""], ["D", "-1"], ["E", "2"]];
    expect(tableRowOrder(rows, "", { column: 1, descending: false })).toEqual([3, 1, 4, 0, 2]);
    expect(tableRowOrder(rows, "", { column: 1, descending: true })).toEqual([0, 1, 4, 3, 2]);
    expect(tableRowOrder(rows, " b ", null)).toEqual([1]);
    expect(tableRowOrder(rows, "", null)).toEqual([0, 1, 2, 3, 4]);
  });
  it("exports all results with quoting and spreadsheet formula escaping", () => {
    const rows = Array.from({ length: 2000 }, (_, i) => [String(i), i === 1999 ? '=HYPERLINK("bad")' : "A,B"]);
    const exported = parseTableFile(tableCsv(["ID", "Value"], rows), ",");
    expect(exported.rows).toHaveLength(2000);
    expect(exported.rows[1999]).toEqual(["1999", '\'=HYPERLINK("bad")']);
    expect(exported.rows[0]).toEqual(["0", "A,B"]);
  });
  it("exports negative and signed numbers as numbers while still escaping formulas", () => {
    const exported = parseTableFile(tableCsv(["Amount"], [["-12.50"], ["+3"], ["-1e3"], ["-1+1"], ["@SUM(A1)"], ["+A1"]]), ",");
    expect(exported.rows).toEqual([["-12.50"], ["+3"], ["-1e3"], ["'-1+1"], ["'@SUM(A1)"], ["'+A1"]]);
  });
  it("copies a table for documents and spreadsheets without markup or formulas from its cells", () => {
    const rows = [["<b>A & B</b>", "-"], ["one\ntwo", "=SUM(A1)"]];
    expect(tableHtml(["Name", "Note"], rows)).toBe("<table><thead><tr><th>Name</th><th>Note</th></tr></thead><tbody><tr><td>&lt;b&gt;A &amp; B&lt;/b&gt;</td><td>-</td></tr><tr><td>one<br>two</td><td>'=SUM(A1)</td></tr></tbody></table>");
    expect(tableTsv(["Name", "Note"], rows)).toBe("Name\tNote\n<b>A & B</b>\t-\n\"one\ntwo\"\t\"'=SUM(A1)\"");
  });
  it("copies a table as Markdown that keeps its columns", () => {
    expect(tableMarkdown(["Name", "Note"], [["a|b", "one\ntwo"]])).toBe("| Name | Note |\n| --- | --- |\n| a\\|b | one<br>two |");
  });
  it("sorts long integer IDs without losing precision", () => {
    expect(tableRowOrder([["9007199254740993"], ["9007199254740992"], ["-9007199254740993"]], "", { column: 0, descending: false })).toEqual([2, 1, 0]);
  });
  it("recognizes only supported file extensions", () => {
    expect(tableDelimiter("Report.CSV")).toBe(",");
    expect(tableDelimiter("report.tsv")).toBe("\t");
    expect(tableDelimiter("report.csv.exe")).toBeNull();
    expect(tableDelimiter("report.xlsx")).toBeNull();
  });
});
