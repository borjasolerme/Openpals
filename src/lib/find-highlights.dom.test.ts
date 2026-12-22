// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { matchRanges } from "./find-highlights";

describe("matches of a search in one message", () => {
  const texts = (html: string, query: string) => {
    const root = document.createElement("div");
    root.innerHTML = html;
    return matchRanges(root, query).map((range) => range.toString());
  };

  it("finds every place, whatever its case, across formatting", () => {
    expect(texts("<p>Send the <b>in</b>voice. INVOICE sent.</p>", "invoice")).toEqual(["invoice", "INVOICE"]);
  });

  it("treats the query as plain words with any space between them", () => {
    expect(texts("<p>cost: a.b\n(c)</p>", "a.b (c)")).toEqual(["a.b\n(c)"]);
    expect(texts("<p>axb</p>", "a.b")).toEqual([]);
    expect(texts("<p>anything</p>", "  ")).toEqual([]);
  });
});
