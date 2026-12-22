import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

import { t } from "@/lib/i18n";
import {
  CHAT_MIN_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_KEY,
  SIMPLE_SIDEBAR_WIDTH_KEY,
  clampSidebarWidth,
  loadSidebarWidth,
  saveSidebarWidth,
} from "@/lib/sidebar-preferences";

import { ResizeEdge, holdPageCursor } from "./ResizeEdge";

function sidebarDefaultWidth(simple: boolean): number {
  return simple ? 280 : 320;
}

/** Narrower than this, the sidebar's dragged edge leaves its column of avatars. */
export const AVATARS_BELOW = 210;
/** Wider than this, the column opens again. */
const OPENS_ABOVE = 220;

/** Whether a drag of the sidebar's edge has it as its column of avatars once the pointer is `wanted` pixels from the
 * sidebar's left. */
export const edgeShowsAvatars = (avatars: boolean, wanted: number): boolean => wanted < AVATARS_BELOW || (avatars && wanted <= OPENS_ABOVE);

export type SidebarSizing = ReturnType<typeof useSidebarWidth>;

export function useSidebarWidth({ simple, sidePanelOpen, sidebarRef }: {
  simple: boolean;
  sidePanelOpen: boolean;
  sidebarRef: RefObject<HTMLElement | null>;
}) {
  const key = simple ? SIMPLE_SIDEBAR_WIDTH_KEY : SIDEBAR_WIDTH_KEY;
  const defaultWidth = sidebarDefaultWidth(simple);
  const cap = simple ? 400 : 480;
  const maxWidth = sidePanelOpen ? defaultWidth : Math.min(cap, window.innerWidth - CHAT_MIN_WIDTH);
  const [savedWidth, setSavedWidth] = useState<number | null>(() => loadSidebarWidth(undefined, key));
  const widthRef = useRef(savedWidth);
  const [resizing, setResizing] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const width = loadSidebarWidth(undefined, key);
    widthRef.current = width;
    setSavedWidth(width);
  }, [key]);
  useEffect(() => () => { if (snapTimer.current) clearTimeout(snapTimer.current); }, []);
  const current = () => Math.min(widthRef.current ?? defaultWidth, maxWidth);
  const resizeTo = (width: number) => {
    const next = clampSidebarWidth(width, sidePanelOpen ? defaultWidth + CHAT_MIN_WIDTH : window.innerWidth, cap);
    if (next === Math.round(sidebarRef.current?.getBoundingClientRect().width ?? defaultWidth)) return null;
    widthRef.current = next;
    sidebarRef.current?.style.setProperty("--sidebar-width", `${next}px`);
    return next;
  };
  const save = (width: number) => {
    setSavedWidth(width);
    saveSidebarWidth(width, undefined, key);
  };
  return {
    width: Math.min(widthRef.current ?? defaultWidth, cap),
    defaultWidth,
    maxWidth,
    resizing,
    /** A drag just took the sidebar to its avatars or back: its width animates, mid-drag too. */
    snapping,
    valueNow: Math.min(savedWidth ?? defaultWidth, maxWidth),
    atMinimum: () => current() <= SIDEBAR_MIN_WIDTH,
    /** A drag begins: the width the sidebar has now. */
    startResize: () => { setResizing(true); return current(); },
    resizeTo,
    /** Back to `width`, unsaved: the drag ends where the sidebar was. */
    restore: (width: number) => {
      widthRef.current = width;
      sidebarRef.current?.style.setProperty("--sidebar-width", `${width}px`);
    },
    snap: () => {
      if (snapTimer.current) clearTimeout(snapTimer.current);
      setSnapping(true);
      snapTimer.current = setTimeout(() => setSnapping(false), 220);
    },
    /** The drag ends, and the width it left is kept. */
    finishResize: () => {
      setResizing(false);
      if (widthRef.current !== null) save(widthRef.current);
    },
    stepResize: (step: number) => {
      const next = resizeTo(current() + step);
      if (next !== null) save(next);
    },
    /** To `width` in one go, animated. */
    jumpTo: (width: number) => {
      const next = resizeTo(width);
      if (next !== null) save(next);
    },
  };
}

/** The sidebar's edge. Dragged, it takes the sidebar's width with it, and past AVATARS_BELOW it leaves the column of
 * avatars or opens the sidebar again. The arrow keys do the same, a step at a time; Home and End go to either end, and a
 * double click back to the width it came with. */
export function SidebarResizeHandle({ sizing, sidebarRef, avatars, avatarsWidth, onAvatars, style }: {
  sizing: SidebarSizing;
  sidebarRef: RefObject<HTMLElement | null>;
  avatars: boolean;
  avatarsWidth: number;
  onAvatars: (avatars: boolean) => void;
  style?: CSSProperties;
}) {
  const drag = useRef<{ avatars: boolean; from: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => () => holdPageCursor(false), []);
  const end = () => {
    const ended = drag.current;
    drag.current = null;
    setDragging(false);
    holdPageCursor(false);
    if (ended) sizing.finishResize();
  };
  return (
    <ResizeEdge
      side="end"
      dragging={dragging}
      aria-label={t("sidebar.resize")}
      aria-valuemin={avatarsWidth}
      aria-valuemax={sizing.maxWidth}
      aria-valuenow={avatars ? avatarsWidth : sizing.valueNow}
      data-sidebar-resize=""
      className="z-20 hidden md:block"
      style={style}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { avatars, from: sizing.startResize() };
        setDragging(true);
        holdPageCursor(true);
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const wanted = event.clientX - (sidebarRef.current?.getBoundingClientRect().left ?? 0);
        const next = edgeShowsAvatars(current.avatars, wanted);
        if (next !== current.avatars) {
          sizing.snap();
          if (next) sizing.restore(current.from);
          onAvatars(next);
        }
        current.avatars = next;
        const width = next ? null : sizing.resizeTo(wanted);
        if (width !== null) event.currentTarget.setAttribute("aria-valuenow", String(width));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => {
        onAvatars(false);
        sizing.jumpTo(sizing.defaultWidth);
      }}
      onKeyDown={(event) => {
        if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          onAvatars(event.key === "Home");
          if (event.key === "End") sizing.jumpTo(sizing.maxWidth);
          return;
        }
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const wider = event.key === "ArrowRight";
        if (avatars) { if (wider) onAvatars(false); return; }
        if (!wider && sizing.atMinimum()) onAvatars(true);
        else sizing.stepResize(wider ? 16 : -16);
      }}
    />
  );
}
