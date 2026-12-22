import { useEffect, useMemo } from "react";

import { lineRange, lineRects, rangePlace } from "./comment-target";
import { watchSelection } from "./selection";
import { useStage, useStageJump, useStageMatches } from "./stage-context";
import { findRanges, paintFind, revealRange } from "@/lib/find-in-dom";

const FIRST_WORDS = 80;

/** Where a quote starts in the drawn text: its first line, since a quote and the page break lines differently. */
export function quotedRange(root: Node, quote: string): Range | null {
  const line = quote.split(/[\n\t]/).map((each) => each.trim()).find(Boolean)?.slice(0, FIRST_WORDS).trim();
  return line ? findRanges(root, line)[0] ?? null : null;
}

/** Find and comments on a selection, for a file drawn as text under `root`. `drawn` changes whenever that text does. */
export function useStageText({ root, scroller, drawn }: { root: HTMLElement | null; scroller: HTMLElement | null; drawn: unknown }): void {
  const { query, match, offerComment } = useStage();
  const ranges = useMemo(() => (root && query.trim() ? findRanges(root, query) : []), [root, query, drawn]);
  useStageMatches(ranges.length);
  useEffect(() => {
    const active = ranges[match] ?? null;
    paintFind(window, ranges, active);
    if (active && scroller) revealRange(active, scroller);
  }, [ranges, match, scroller]);
  useEffect(() => () => paintFind(window, [], null), []);
  useStageJump(({ text, spot }) => {
    if (!root || !scroller) return null;
    const range = spot.line && root.matches("[data-lines]") ? lineRange(root, spot.line) : quotedRange(root, text);
    if (range) revealRange(range, scroller);
    return { rects: () => range ? lineRects(range) : [], lines: true };
  });
  useEffect(() => {
    if (root) return watchSelection({ document, root, place: rangePlace, offer: offerComment });
  }, [root, offerComment]);
}
