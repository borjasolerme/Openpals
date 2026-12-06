// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { FIND_ACTIVE_HIGHLIGHT, FIND_HIGHLIGHT, findRanges, paintFind, readDomText } from "./find-in-dom";

function tree(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
}

describe("readDomText", () => {
  it("reads blocks and line breaks as separate lines and skips styles and scripts", () => {
    const { text } = readDomText(tree("<h1>Fees</h1><p>The berth <b>fee</b> is due<br>monthly.</p><style>p{color:red}</style><script>fee()</script>"));
    expect(text).toBe("Fees\nThe berth fee is due\nmonthly.");
  });
});

describe("findRanges", () => {
  it("covers each match, also one that runs across inline elements", () => {
    const root = tree("<p>Late <b>fe</b>e applies. <i>Fee</i> waived.</p>");
    const ranges = findRanges(root, "fee");
    expect(ranges.map(String)).toEqual(["fee", "Fee"]);
    expect(ranges[0]!.startContainer.parentElement?.tagName).toBe("B");
    expect(ranges[0]!.endContainer.parentElement?.tagName).toBe("P");
  });

  it("does not join the end of one paragraph to the start of the next", () => {
    expect(findRanges(tree("<p>berth</p><p>fee</p>"), "berthfee")).toEqual([]);
    expect(findRanges(tree("<p>berth</p><p>fee</p>"), "berth fee").map(String)).toEqual(["berthfee"]);
  });

  it("finds a phrase laid out as one span per line, the way a PDF text layer is", () => {
    const root = tree("<span>crane revenue each</span><br><span>quarter.</span>");
    expect(findRanges(root, "each quarter")).toHaveLength(1);
  });

  it("finds nothing for a blank query", () => {
    expect(findRanges(tree("<p>fee</p>"), " ")).toEqual([]);
  });
});

describe("paintFind", () => {
  function view() {
    const marks = new Map<string, { ranges: Range[] }>();
    class Highlight { ranges: Range[]; constructor(...ranges: Range[]) { this.ranges = ranges; } }
    return { marks, window: { CSS: { highlights: marks }, Highlight } as unknown as Window };
  }

  it("marks every match and the current one apart, and clears both when there are none", () => {
    const ranges = findRanges(tree("<p>fee and fee</p>"), "fee");
    const { marks, window } = view();
    paintFind(window, ranges, ranges[1]!);
    expect(marks.get(FIND_HIGHLIGHT)?.ranges).toHaveLength(2);
    expect(marks.get(FIND_ACTIVE_HIGHLIGHT)?.ranges).toEqual([ranges[1]]);
    paintFind(window, [], null);
    expect(marks.size).toBe(0);
  });

  it("does nothing in a browser without the highlight API", () => {
    expect(() => paintFind({} as Window, findRanges(tree("<p>fee</p>"), "fee"), null)).not.toThrow();
    expect(() => paintFind(null, [], null)).not.toThrow();
  });
});
