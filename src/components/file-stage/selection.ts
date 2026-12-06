import type { StageSelection } from "./stage-context";

const SETTLE_MS = 150;

interface SelectionWatch {
  /** The document the selection lives in: the page's, or a frame's. */
  document: Document;
  root: Node;
  /** Where the document's own viewport starts in the window: a frame's corner, or nothing for the page. */
  origin?: () => { left: number; top: number };
  place?: (range: Range) => string | undefined;
  offer: (selection: StageSelection | null) => void;
}

/** Offers the text selected under `root` for a comment once the selection has stopped moving. */
export function watchSelection({ document, root, origin, place, offer }: SelectionWatch): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let offered = false;
  const read = () => {
    const selection = document.getSelection();
    const range = selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const text = range && root.contains(range.commonAncestorContainer) ? selection!.toString() : "";
    if (!range || !text.trim()) {
      if (offered) offer(null);
      offered = false;
      return;
    }
    const rects = range.getClientRects();
    const rect = rects.item(rects.length - 1) ?? range.getBoundingClientRect();
    const shift = origin?.() ?? { left: 0, top: 0 };
    offered = true;
    offer({
      text,
      place: place?.(range),
      anchor: { left: rect.left + shift.left, top: rect.top + shift.top, bottom: rect.bottom + shift.top },
      clear: () => selection!.removeAllRanges(),
    });
  };
  const onChange = () => {
    clearTimeout(timer);
    timer = setTimeout(read, SETTLE_MS);
  };
  document.addEventListener("selectionchange", onChange);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("selectionchange", onChange);
    if (offered) offer(null);
  };
}
