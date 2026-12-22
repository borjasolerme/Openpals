const MATCHES = "find-match";
const CURRENT = "search-result-text";
const MESSAGE_TEXT = ".chat-md, .chat-text";

/** Every place `query` appears in one text root, across the elements its words are split over. */
export function matchRanges(root: Element, query: string, limit = Number.POSITIVE_INFINITY): Range[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const nodes: Array<{ node: Text; start: number }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = "";
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  const at = (offset: number, end: boolean) => nodes.findLast(({ start }) => end ? start < offset : start <= offset)!;
  const pattern = new RegExp(words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "giu");
  const ranges: Range[] = [];
  for (const match of text.matchAll(pattern)) {
    const from = at(match.index, false);
    const to = at(match.index + match[0].length, true);
    const range = document.createRange();
    range.setStart(from.node, match.index - from.start);
    range.setEnd(to.node, match.index + match[0].length - to.start);
    ranges.push(range);
    if (ranges.length >= limit) break;
  }
  return ranges;
}

/** Tints every match in the rows on screen, and again as rows come and go. Returns the way to take the tint off. */
export function highlightMatches(transcript: HTMLElement, query: string): () => void {
  if (typeof CSS === "undefined" || !CSS.highlights || !query.trim()) return () => {};
  let frame = 0;
  const paint = () => {
    frame = 0;
    const roots = [...transcript.querySelectorAll(MESSAGE_TEXT)];
    CSS.highlights.set(MATCHES, new Highlight(...roots.flatMap((root) => matchRanges(root, query))));
  };
  const later = () => { frame ||= requestAnimationFrame(paint); };
  paint();
  const observer = new MutationObserver(later);
  observer.observe(transcript, { childList: true, subtree: true, characterData: true });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    CSS.highlights.delete(MATCHES);
  };
}

/** Marks the match a search landed on; returns the way to take the mark off. */
export function highlightCurrent(range: Range): () => void {
  if (typeof CSS === "undefined" || !CSS.highlights) return () => {};
  const highlight = new Highlight(range);
  highlight.priority = 1;
  CSS.highlights.set(CURRENT, highlight);
  return () => { if (CSS.highlights.get(CURRENT) === highlight) CSS.highlights.delete(CURRENT); };
}

export function clearCurrentHighlight(): void {
  if (typeof CSS !== "undefined") CSS.highlights?.delete(CURRENT);
}
