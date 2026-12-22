import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { t } from "@/lib/i18n";
import { reducedMotion } from "@/lib/reduced-motion";
import {
  clampSidePanelWidth, readSidePanelWidth, SIDE_PANEL_CLOSE_WIDTH, SIDE_PANEL_DEFAULT_WIDTH, SIDE_PANEL_MIN_WIDTH, writeSidePanelWidth,
} from "@/lib/side-panel";
import type { SidePanelKind } from "@/state/store-types";
import { holdPageCursor, ResizeEdge } from "../ResizeEdge";

const MOTION_MS = 300;
const KEY_STEP = 40;
const OVERLAYS = '[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open]';

/** The panel on screen, which outlives `kind` until it has finished closing. */
function useShownPanel(kind: SidePanelKind | null) {
  const open = kind !== null;
  const [shown, setShown] = useState(kind);
  const [wasOpen, setWasOpen] = useState(open);
  const [moving, setMoving] = useState(false);
  if (kind && kind !== shown) setShown(kind);
  if (open !== wasOpen) {
    setWasOpen(open);
    setMoving(true);
  }
  useEffect(() => {
    if (!moving) return;
    const done = setTimeout(() => {
      setMoving(false);
      if (!open) setShown(null);
    }, reducedMotion() ? 0 : MOTION_MS);
    return () => clearTimeout(done);
  }, [moving, open]);
  return { shown: kind ?? shown, open, moving };
}

const roomOf = (slot: HTMLElement) => slot.offsetWidth + (slot.parentElement?.querySelector<HTMLElement>(":scope > main")?.offsetWidth ?? 0);

/** What the panel shares with the chat, in pixels. */
function useRoom(root: RefObject<HTMLElement | null>): number {
  const [room, setRoom] = useState(Infinity);
  useLayoutEffect(() => {
    const slot = root.current, chat = slot?.parentElement;
    if (!slot || !chat || typeof ResizeObserver === "undefined") return;
    const measure = () => setRoom(roomOf(slot) || Infinity);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(chat);
    return () => observer.disconnect();
  }, [root]);
  return room;
}

/** Focus follows the panel in and back out, and never leaves a field the person is typing in. */
function usePanelFocus(root: RefObject<HTMLElement | null>, kind: SidePanelKind | null) {
  const opener = useRef<HTMLElement | null>(null);
  const previous = useRef(kind);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = kind;
    if (kind === before) return;
    const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    if (kind) {
      if (!before) opener.current = active;
      if (!active || active.closest("button")) root.current?.focus({ preventScroll: true });
    } else if (active && root.current?.contains(active)) {
      const target = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('[data-tour="composer"] textarea');
      target?.focus({ preventScroll: true });
    }
  }, [kind, root]);
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if ([...document.querySelectorAll(OVERLAYS)].some((overlay) => !overlay.closest("[inert]") && overlay.getClientRects().length > 0)) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
}

/** The column beside the chat. It draws whichever panel is open, and owns what they share: the width, how it opens and
 * closes, the edge that resizes it, Escape and focus. */
export function SidePanelSlot({ kind, render, onClose }: {
  kind: SidePanelKind | null;
  render: (kind: SidePanelKind) => ReactNode;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState(readSidePanelWidth);
  const width = clampSidePanelWidth(chosen, useRoom(root));
  const { shown, open, moving } = useShownPanel(kind);
  usePanelFocus(root, kind);
  useEscape(open, onClose);
  const resize = (next: number) => {
    setChosen(next);
    writeSidePanelWidth(next);
  };
  return (
    <div ref={root} tabIndex={-1} className="side-panel" data-side-panel={shown ?? undefined}
      data-state={open ? "open" : shown ? "closing" : "closed"} data-moving={moving ? "" : undefined} inert={!open}
      style={{ "--side-panel-width": `${width}px` } as CSSProperties}>
      {shown && (
        <div className="side-panel-content">
          {render(shown)}
          <PanelEdge root={root} width={width} onResize={resize} onClose={onClose} />
        </div>
      )}
    </div>
  );
}

function PanelEdge({ root, width, onResize, onClose }: {
  root: RefObject<HTMLDivElement | null>;
  width: number;
  onResize: (width: number) => void;
  onClose: () => void;
}) {
  const drag = useRef<{ x: number; width: number; room: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => () => holdPageCursor(false), []);

  const draw = (next: number) => root.current?.style.setProperty("--side-panel-width", `${next}px`);
  const hold = (held: boolean) => {
    setDragging(held);
    holdPageCursor(held);
    root.current?.toggleAttribute("data-resizing", held);
  };
  const widthAt = (event: PointerEvent, from: { x: number; width: number }) => {
    const toEnd = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    return from.width + (from.x - event.clientX) * toEnd;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const slot = root.current;
    if (!slot || event.button !== 0) return;
    event.preventDefault();
    drag.current = { x: event.clientX, width: slot.offsetWidth, room: roomOf(slot) };
    event.currentTarget.setPointerCapture(event.pointerId);
    hold(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) draw(clampSidePanelWidth(widthAt(event, drag.current), drag.current.room));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from) return;
    drag.current = null;
    hold(false);
    if (event.clientX === from.x) return;
    const wanted = widthAt(event, from);
    if (wanted < SIDE_PANEL_CLOSE_WIDTH) {
      draw(width);
      onClose();
    } else onResize(clampSidePanelWidth(wanted, from.room));
  };
  const onPointerCancel = () => {
    if (!drag.current) return;
    drag.current = null;
    hold(false);
    draw(width);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const slot = root.current;
    if (!slot || event.ctrlKey || event.metaKey || event.altKey) return;
    const now = slot.offsetWidth;
    const wanted = event.key === "ArrowLeft" ? now + KEY_STEP
      : event.key === "ArrowRight" ? now - KEY_STEP
      : event.key === "Home" ? SIDE_PANEL_MIN_WIDTH
      : event.key === "End" ? Number.MAX_SAFE_INTEGER
      : null;
    if (wanted === null) return;
    event.preventDefault();
    onResize(clampSidePanelWidth(wanted, roomOf(slot)));
  };

  const hint = t("sidePanel.resizeHint");
  return <ResizeEdge
    side="start"
    dragging={dragging}
    aria-label={t("computer.resizeAria")}
    aria-description={hint}
    title={hint}
    aria-valuemin={SIDE_PANEL_MIN_WIDTH}
    aria-valuenow={width}
    data-side-panel-handle=""
    onPointerDown={onPointerDown}
    onPointerMove={onPointerMove}
    onPointerUp={onPointerUp}
    onPointerCancel={onPointerCancel}
    onDoubleClick={() => onResize(SIDE_PANEL_DEFAULT_WIDTH)}
    onKeyDown={onKeyDown}
    className="z-10 max-md:hidden"
  />;
}
