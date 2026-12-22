import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties } from "react";

import { CommentBox, type CommentRecipient } from "../CommentBox";
import { areaTarget, blocksIn, blockTarget, isControl, overText, pointTarget, type Area, type Point, type Surface } from "./comment-target";
import type { StageLanding, StageTarget } from "./stage-context";
import { CITATION_MAX_COMMENT_LENGTH } from "@/lib/citations";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

const DRAG_THRESHOLD_PX = 4;
const RING_GAP_PX = 4;
const BOX_GAP_PX = 10;
const BOX_WIDTH_PX = 360;
const BOX_ROOM_PX = 144;
const EDGE_PX = 8;

interface Press { surface: Surface; from: Point; selecting: boolean; moved: boolean }

const areaBetween = (from: Point, to: Point): Area => ({
  left: Math.min(from.x, to.x), top: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y),
});

/** The pointer while commenting: a speech bubble in the bot's colour whose tail points at the spot. */
function bubbleCursor(fill: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M4 20V11a8 8 0 1 1 8 8H6.500z" fill="${fill}" stroke="white" stroke-width="4" stroke-linejoin="round" paint-order="stroke"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 5 19, crosshair`;
}

/** Turns presses in the open file into things to comment on. Text is selected as usual; anything else is an area. */
function useGestures({ surfaces, active, busy, onArea, onPick, onPressing }: {
  surfaces: readonly Surface[];
  active: boolean;
  busy: () => boolean;
  onArea: (area: Area | null) => void;
  onPick: (target: StageTarget) => void;
  onPressing: (pressing: boolean) => void;
}) {
  const latest = useRef({ busy, onArea, onPick, onPressing });
  latest.current = { busy, onArea, onPick, onPressing };
  useEffect(() => {
    if (!active) return;
    const listening = new AbortController();
    const { signal } = listening;
    let press: Press | null = null;
    const inWindow = (surface: Surface, area: Area): Area => {
      const origin = surface.origin?.();
      return origin ? { ...area, left: area.left + origin.left, top: area.top + origin.top } : area;
    };
    for (const surface of surfaces) {
      const { root } = surface;
      const page = root.ownerDocument;
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || isControl(event.target)) return;
        if (latest.current.busy()) { event.preventDefault(); event.stopPropagation(); return; }
        const from = { x: event.clientX, y: event.clientY };
        const inGrid = (event.target as Element).closest("[role=gridcell], [role=rowheader], [role=columnheader]") !== null;
        press = { surface, from, moved: false, selecting: inGrid || (!event.altKey && overText(surface, from)) };
        latest.current.onPressing(true);
        if (!press.selecting) event.preventDefault();
        if (!inGrid) event.stopPropagation();
      }, { capture: true, signal });
      page.addEventListener("pointermove", (event) => {
        if (press?.surface !== surface) return;
        const to = { x: event.clientX, y: event.clientY };
        press.moved ||= Math.hypot(to.x - press.from.x, to.y - press.from.y) >= DRAG_THRESHOLD_PX;
        if (press.moved && !press.selecting) latest.current.onArea(inWindow(surface, areaBetween(press.from, to)));
      }, { signal });
      const release = (event: PointerEvent) => {
        if (press?.surface !== surface) return;
        const { from, moved, selecting } = press;
        press = null;
        latest.current.onArea(null);
        latest.current.onPressing(false);
        if (event.type === "pointercancel") return;
        if (moved && !selecting) latest.current.onPick(areaTarget(surface, areaBetween(from, { x: event.clientX, y: event.clientY })));
        else if (!moved && !(event.target as Element).closest("[role=grid]")) {
          const under = page.elementFromPoint(from.x, from.y);
          if (under) latest.current.onPick(pointTarget(surface, under, from));
        }
      };
      page.addEventListener("pointerup", release, { signal });
      page.addEventListener("pointercancel", release, { signal });
      // A link in the file is something to comment on here, not somewhere to go.
      root.addEventListener("click", (event) => { if (!isControl(event.target)) { event.preventDefault(); event.stopPropagation(); } }, { capture: true, signal });
      root.addEventListener("dblclick", (event) => { if (!isControl(event.target)) event.stopPropagation(); }, { capture: true, signal });
    }
    return () => listening.abort();
  }, [surfaces, active]);
}

/** The arrow keys walk through what the file is made of, Enter comments on it. */
function useBlockKeys({ surfaces, active, onPick }: { surfaces: readonly Surface[]; active: boolean; onPick: (target: StageTarget) => void }) {
  const [block, setBlock] = useState<{ surface: Surface; element: HTMLElement } | null>(null);
  const latest = useRef(block);
  latest.current = block;
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => { if (!active) setBlock(null); }, [active]);
  const onKey = useCallback((event: KeyboardEvent): boolean => {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === "Enter" && latest.current) {
      const { surface, element } = latest.current;
      setBlock(null);
      pick.current(blockTarget(surface, element));
      return true;
    }
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (event.key === "Escape" && latest.current) { setBlock(null); return true; }
    if (!step) return false;
    const all = surfaces.flatMap((surface) => blocksIn(surface.root).map((element) => ({ surface, element })));
    if (!all.length) return false;
    const at = all.findIndex(({ element }) => element === latest.current?.element);
    const next = all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length]!;
    next.element.scrollIntoView({ block: "nearest" });
    setBlock(next);
    return true;
  }, [surfaces]);
  return { block, onKey };
}

/** Redraws while what it shows can move: a scroll in any part of the file, or a change of size. */
function useFollow(surfaces: readonly Surface[], active: boolean) {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const follow = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(redraw); };
    const watching = new AbortController();
    const size = new ResizeObserver(follow);
    for (const { root } of surfaces) {
      root.ownerDocument.addEventListener("scroll", follow, { capture: true, passive: true, signal: watching.signal });
      root.addEventListener("transitionend", follow, { signal: watching.signal });
      size.observe(root);
    }
    return () => { watching.abort(); size.disconnect(); cancelAnimationFrame(frame); };
  }, [surfaces, active]);
}

function Rings({ rects, layer, text = false }: { rects: readonly DOMRect[]; layer: DOMRect; text?: boolean }) {
  return rects.map((rect, index) => <span key={index} aria-hidden="true" data-comment-ring
    className={cn("pointer-events-none absolute rounded-md", text ? "bg-(--comment-fill)/26" : "border-[1.5px] border-(--comment-fill)/90 bg-(--comment-fill)/12")}
    style={text
      ? { left: rect.left - layer.left, top: rect.top - layer.top, width: rect.width, height: rect.height }
      : { left: rect.left - layer.left - RING_GAP_PX, top: rect.top - layer.top - RING_GAP_PX, width: rect.width + 2 * RING_GAP_PX, height: rect.height + 2 * RING_GAP_PX }} />);
}

function boxPlace(target: DOMRect, layer: DOMRect, bottomRoom: number): { style: CSSProperties; above: boolean } {
  const left = Math.max(EDGE_PX, Math.min(target.left - layer.left, layer.width - BOX_WIDTH_PX - EDGE_PX));
  const below = layer.bottom - bottomRoom - target.bottom;
  const above = below < BOX_ROOM_PX && target.top - layer.top > below;
  const inside = (place: number) => Math.max(EDGE_PX, Math.min(place, layer.height - bottomRoom - BOX_ROOM_PX / 2));
  return above
    ? { above, style: { left, bottom: Math.min(layer.height - BOX_ROOM_PX / 2, layer.bottom - target.top + BOX_GAP_PX) } }
    : { above, style: { left, top: inside(target.bottom - layer.top + BOX_GAP_PX) } };
}

const LANDING_MS = 1800;

/** Rings a comment's place for a moment after the person jumped to it. */
export function LandingRings({ surfaces, landing, fill, onDone }: { surfaces: readonly Surface[]; landing: StageLanding; fill: string | undefined; onDone: () => void }) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  useFollow(surfaces, true);
  useEffect(() => {
    const timer = setTimeout(onDone, LANDING_MS);
    return () => clearTimeout(timer);
  }, [landing, onDone]);
  return <div ref={setLayer} data-stage-landing="" className="pointer-events-none absolute inset-0 z-[1] animate-fade-in overflow-hidden" style={{ "--comment-fill": fill ?? "var(--color-accent)" } as CSSProperties}>
    {layer && <Rings layer={layer.getBoundingClientRect()} rects={landing.rects()} text={landing.lines} />}
  </div>;
}

export interface CommentKeys { onKey: (event: KeyboardEvent) => boolean }

/** Comment mode over the open file: picks what to comment on, rings it and takes the comment beside it. */
export function CommentLayer({ surfaces, offer, recipient, bottomRoom, keys, onPicking, onComment }: {
  surfaces: readonly Surface[];
  /** Text or cells the viewer itself has selected. */
  offer: StageTarget | null;
  recipient: CommentRecipient | null;
  /** Height kept clear for the composer over the file. */
  bottomRoom: number;
  keys: { current: CommentKeys | null };
  /** Something is picked and its comment is being written. */
  onPicking: (picking: boolean) => void;
  onComment: (target: StageTarget, comment: string) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Area | null>(null);
  const [pressing, setPressing] = useState(false);
  const [picked, setPicked] = useState<{ id: number; target: StageTarget } | null>(null);
  const [text, setText] = useState("");
  const count = useRef(0);
  const open = useCallback((target: StageTarget) => { setText(""); setPicked({ id: count.current += 1, target }); }, []);
  const close = useCallback(() => {
    picked?.target.clear();
    setPicked(null);
    setText("");
    surfaces[0]?.root.focus({ preventScroll: true });
  }, [surfaces, picked]);

  const busy = () => {
    if (!picked) return false;
    if (text.trim()) layer.current?.querySelector("textarea")?.focus({ preventScroll: true });
    else close();
    return true;
  };
  useGestures({ surfaces, active: true, busy, onArea: setArea, onPick: open, onPressing: setPressing });
  const { block, onKey } = useBlockKeys({ surfaces, active: !picked, onPick: open });
  useEffect(() => {
    keys.current = { onKey };
    return () => { keys.current = null; };
  }, [keys, onKey]);
  useEffect(() => { if (offer && !pressing) open(offer); }, [offer, pressing, open]);
  useFollow(surfaces, picked !== null || block !== null);
  const picking = picked !== null;
  useEffect(() => { onPicking(picking); }, [picking, onPicking]);
  const cursor = recipient ? bubbleCursor(recipient.fill) : undefined;
  useLayoutEffect(() => {
    for (const { root } of surfaces) {
      root.dataset.commenting = "";
      root.style.setProperty("--comment-cursor", cursor ?? "crosshair");
    }
    return () => { for (const { root } of surfaces) { delete root.dataset.commenting; root.style.removeProperty("--comment-cursor"); } };
  }, [surfaces, cursor]);

  const bounds = layer.current?.getBoundingClientRect() ?? new DOMRect();
  const rects = picked?.target.rects() ?? [];
  const around = rects.length ? rects.reduce((all, rect) => {
    const left = Math.min(all.left, rect.left), top = Math.min(all.top, rect.top);
    return new DOMRect(left, top, Math.max(all.right, rect.right) - left, Math.max(all.bottom, rect.bottom) - top);
  }) : null;
  const place = around && boxPlace(around, bounds, bottomRoom);
  return <div ref={layer} className="pointer-events-none absolute inset-0 z-[1] overflow-hidden" style={{ "--comment-fill": recipient?.fill ?? "var(--color-accent)" } as CSSProperties}>
    {area && <Rings layer={bounds} rects={[new DOMRect(area.left, area.top, area.width, area.height)]} />}
    {block && <Rings layer={bounds} rects={blockTarget(block.surface, block.element).rects()} />}
    {picked && <Rings layer={bounds} rects={rects} text={picked.target.lines} />}
    {picked && place && <CommentBox key={picked.id} id={String(picked.id)} label={t("markup.notePlaceholder")} fieldLabel={t("markup.notePlaceholder")}
      text={text} maxLength={CITATION_MAX_COMMENT_LENGTH} recipient={recipient} onText={setText} onCancel={close}
      onSave={() => { onComment(picked.target, text.trim()); close(); }}
      style={place.style} className={cn("pointer-events-auto", place.above ? "origin-bottom-left" : "origin-top-left")} />}
  </div>;
}
