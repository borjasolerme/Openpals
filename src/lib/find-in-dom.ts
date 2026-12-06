import { findMatches } from "./find-in-text";

const BLOCK_TAGS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DIV", "DL", "DT", "FIGCAPTION", "FIGURE", "FOOTER", "H1", "H2", "H3", "H4",
  "H5", "H6", "HEADER", "HR", "LI", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "TD", "TH", "TR", "UL",
]);
const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"]);

interface TextChunk { node: Text; start: number }

/** The text under `root` as one string, a line break between blocks, with where each text node starts in it. */
export function readDomText(root: Node): { text: string; chunks: TextChunk[] } {
  const chunks: TextChunk[] = [];
  let text = "";
  let breakDue = false;
  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      const data = (node as Text).data;
      if (!data) return;
      if (breakDue && text) text += "\n";
      breakDue = false;
      chunks.push({ node: node as Text, start: text.length });
      text += data;
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = (node as Element).tagName;
    if (SKIPPED_TAGS.has(tag)) return;
    const block = BLOCK_TAGS.has(tag);
    if (block || tag === "BR") breakDue = true;
    for (const child of node.childNodes) visit(child);
    if (block) breakDue = true;
  };
  visit(root);
  return { text, chunks };
}

function chunkAt(chunks: TextChunk[], offset: number): TextChunk | null {
  let low = 0, high = chunks.length - 1, found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (chunks[middle]!.start <= offset) { found = middle; low = middle + 1; } else high = middle - 1;
  }
  return found < 0 ? null : chunks[found]!;
}

export function findRanges(root: Node, query: string): Range[] {
  const { text, chunks } = readDomText(root);
  const document = root.ownerDocument ?? (root as Document);
  const ranges: Range[] = [];
  for (const match of findMatches(text, query)) {
    const first = chunkAt(chunks, match.start);
    const last = chunkAt(chunks, match.end - 1);
    if (!first || !last) continue;
    const range = document.createRange();
    range.setStart(first.node, Math.min(first.node.length, match.start - first.start));
    range.setEnd(last.node, Math.min(last.node.length, match.end - last.start));
    ranges.push(range);
  }
  return ranges;
}

export const FIND_HIGHLIGHT = "file-find";
export const FIND_ACTIVE_HIGHLIGHT = "file-find-active";

type HighlightWindow = Window & {
  CSS?: { highlights?: { set(name: string, value: unknown): void; delete(name: string): void } };
  Highlight?: new (...ranges: Range[]) => unknown;
};

/** Marks the matches in `view`'s document with the CSS Custom Highlight API, which leaves the document's nodes alone;
 * a browser without it (Firefox before 140) shows no marks. */
export function paintFind(view: Window | null | undefined, ranges: Range[], active: Range | null): void {
  const target = view as HighlightWindow | null | undefined;
  const highlights = target?.CSS?.highlights;
  const Highlight = target?.Highlight;
  if (!highlights || !Highlight) return;
  if (ranges.length) highlights.set(FIND_HIGHLIGHT, new Highlight(...ranges));
  else highlights.delete(FIND_HIGHLIGHT);
  if (active) highlights.set(FIND_ACTIVE_HIGHLIGHT, new Highlight(active));
  else highlights.delete(FIND_ACTIVE_HIGHLIGHT);
}

/** Scrolls `scroller` (an element, or a frame's window) so `range` sits in the middle of it. */
export function revealRange(range: Range, scroller: Element | Window): void {
  const rect = range.getBoundingClientRect();
  if ("innerHeight" in scroller) {
    scroller.scrollBy({ top: rect.top + rect.height / 2 - scroller.innerHeight / 2, left: rect.left < 0 || rect.right > scroller.innerWidth ? rect.left - scroller.innerWidth / 2 : 0, behavior: "instant" });
    return;
  }
  const frame = scroller.getBoundingClientRect();
  scroller.scrollBy({
    top: rect.top + rect.height / 2 - (frame.top + scroller.clientHeight / 2),
    left: rect.left < frame.left || rect.right > frame.left + scroller.clientWidth ? rect.left - (frame.left + scroller.clientWidth / 2) : 0,
    behavior: "instant",
  });
}
