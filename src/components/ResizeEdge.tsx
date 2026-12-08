import type { CSSProperties, HTMLAttributes, Ref } from "react";

import { cn } from "@/lib/cn";

/** Electron gives a later no-drag region precedence over a window-drag header it overlaps; -webkit-app-region is not in
 * React's CSSProperties type. */
const NO_WINDOW_DRAG = { WebkitAppRegion: "no-drag" } as CSSProperties;

/** While an edge is dragged the whole page shows the resize cursor and selects no text, wherever the pointer is. */
export function holdPageCursor(held: boolean) {
  document.body.style.cursor = held ? "col-resize" : "";
  document.body.style.userSelect = held ? "none" : "";
}

/** Where the strip sits on its pane: `end` straddles the pane's trailing hairline; `start` stays inside the pane over
 * its leading hairline, so it never covers the scrollbar of the conversation beside it. */
const SIDES = {
  end: "-end-1.5 w-3 after:start-[5px]",
  start: "start-0 w-2.5 after:-start-px",
} as const;

/** The draggable edge of a pane, the same for the sidebar and every docked panel: it draws nothing but the pane's
 * hairline, a shade darker while hovered or dragged, and the focus colour there when reached with the keyboard. */
export function ResizeEdge({ side, dragging, className, style, ref, ...props }: HTMLAttributes<HTMLDivElement> & {
  side: keyof typeof SIDES;
  dragging: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      tabIndex={0}
      {...props}
      data-dragging={dragging ? "" : undefined}
      style={{ ...NO_WINDOW_DRAG, ...style }}
      className={cn("absolute inset-y-0 cursor-col-resize touch-none outline-none",
        "after:absolute after:inset-y-0 after:w-px after:transition-colors after:duration-120",
        "hover:after:bg-line-strong data-dragging:after:bg-line-strong focus-visible:after:w-0.5 focus-visible:after:bg-focus",
        SIDES[side], className)}
    />
  );
}
