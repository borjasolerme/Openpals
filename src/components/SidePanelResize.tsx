import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { t } from "@/lib/i18n";

/** The panels that dock beside a conversation; each remembers its own width. */
export type SidePanelKind = "file" | "computer" | "settings" | "room" | "inspector" | "activity" | "notifications";

export const CHAT_MIN_WIDTH = 360;
export const SIDE_PANEL_MIN_WIDTH = 320;
const STEP = 40;
/** Electron gives a later no-drag region precedence over a window-drag header it overlaps; -webkit-app-region is not in
 * React's CSSProperties type. */
const NO_WINDOW_DRAG = { WebkitAppRegion: "no-drag" } as CSSProperties;
const LEGACY_KEYS: Partial<Record<SidePanelKind, string>> = { computer: "openpals-computer-panel-width" };

const storageKey = (kind: SidePanelKind) => `openpals-side-panel-width:${kind}`;

function readWidth(kind: SidePanelKind): number | null {
  try {
    const raw = localStorage.getItem(storageKey(kind)) ?? (LEGACY_KEYS[kind] ? localStorage.getItem(LEGACY_KEYS[kind]!) : null);
    const stored = Number(raw);
    return raw !== null && Number.isFinite(stored) && stored >= SIDE_PANEL_MIN_WIDTH ? Math.round(stored) : null;
  } catch {
    return null;
  }
}

function writeWidth(kind: SidePanelKind, width: number | null): void {
  try {
    if (width === null) localStorage.removeItem(storageKey(kind));
    else localStorage.setItem(storageKey(kind), String(width));
    if (LEGACY_KEYS[kind]) localStorage.removeItem(LEGACY_KEYS[kind]!);
  } catch {
  }
}

/** The widest `panel` may grow while the conversation beside it keeps its minimum. */
export function sidePanelMaxWidth(panel: HTMLElement): number {
  const chat = panel.parentElement?.querySelector<HTMLElement>(":scope > main");
  const room = chat ? chat.offsetWidth - CHAT_MIN_WIDTH : window.innerWidth * 0.5;
  return Math.max(SIDE_PANEL_MIN_WIDTH, panel.offsetWidth + room);
}

/** A docked panel's width: null keeps the panel's own default until the person drags its edge. Spread `panel` on the
 * panel and render `SidePanelHandle` with `handle` as its last child. */
export function useSidePanelResize(kind: SidePanelKind) {
  const [width, setWidth] = useState<number | null>(() => readWidth(kind));
  const set = useCallback((next: number | null) => {
    setWidth(next);
    writeWidth(kind, next);
  }, [kind]);
  return {
    panel: {
      "data-side-panel": kind,
      ...(width === null ? {} : { "data-side-panel-sized": "", style: { "--side-panel-width": `${width}px` } as CSSProperties }),
    },
    handle: { width, set },
  };
}

export function SidePanelHandle({ handle }: { handle: ReturnType<typeof useSidePanelResize>["handle"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number; max: number } | null>(null);
  const [shown, setShown] = useState<{ now: number; max: number } | null>(null);
  const panel = () => ref.current?.parentElement ?? null;
  const clamp = (value: number, max: number) => Math.round(Math.min(max, Math.max(SIDE_PANEL_MIN_WIDTH, value)));

  useEffect(() => {
    const element = panel();
    if (!element) return;
    const read = () => setShown({ now: element.offsetWidth, max: sidePanelMaxWidth(element) });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const element = panel();
    if (!element || event.button !== 0) return;
    event.preventDefault();
    drag.current = { x: event.clientX, width: element.offsetWidth, max: sidePanelMaxWidth(element) };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (from) handle.set(clamp(from.width + from.x - event.clientX, from.max));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const element = panel();
    if (!element || event.ctrlKey || event.metaKey || event.altKey) return;
    const max = sidePanelMaxWidth(element);
    const next = event.key === "ArrowLeft" ? element.offsetWidth + STEP
      : event.key === "ArrowRight" ? element.offsetWidth - STEP
      : event.key === "Home" ? SIDE_PANEL_MIN_WIDTH
      : event.key === "End" ? max
      : null;
    if (next === null) return;
    event.preventDefault();
    handle.set(clamp(next, max));
  };

  const hint = t("sidePanel.resizeHint");
  return <div
    ref={ref}
    role="separator"
    aria-orientation="vertical"
    aria-label={t("computer.resizeAria")}
    aria-description={hint}
    title={hint}
    aria-valuemin={SIDE_PANEL_MIN_WIDTH}
    aria-valuemax={shown?.max}
    aria-valuenow={shown?.now}
    tabIndex={0}
    data-side-panel-handle=""
    style={NO_WINDOW_DRAG}
    onPointerDown={onPointerDown}
    onPointerMove={onPointerMove}
    onPointerUp={onPointerUp}
    onPointerCancel={onPointerUp}
    onDoubleClick={() => handle.set(null)}
    onKeyDown={onKeyDown}
    className="absolute inset-y-0 start-0 z-10 w-1.5 cursor-col-resize touch-none hover:bg-accent/40 focus-visible:bg-accent/60 focus-visible:outline-none"
  />;
}
