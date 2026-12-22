import { botDropPlace, type BotDrop } from "./sidebar-bot-drop";
import { LONG_PRESS_MS, autoScrollStep, contains, pastThreshold, pinPlaceAt, pinRowAt, pinZone, type Point } from "./sidebar-drag";

export interface DragSource { id: string; from: "pins" | "list" }

export type DragTarget =
  | { zone: "pins"; index: number }
  /** The list as a whole: where a pin is let go. */
  | { zone: "list" }
  | ({ zone: "row" } & BotDrop);

export interface SidebarDrag {
  source: DragSource;
  target: DragTarget | null;
  /** The pointer let go, and the preview is on its way to where the bot now is. */
  landing: boolean;
}

export interface SidebarDragHost {
  root(): HTMLElement | null;
  /** What can be dragged now: `pins` in the order shown, and the bots of the list a row can move among. */
  items(): { enabled: boolean; pins: readonly string[]; movable: readonly string[]; has(id: string): boolean };
  show(drag: SidebarDrag | null): void;
  /** The pointer let go over `target`, or over nothing. */
  drop(source: DragSource, target: DragTarget | null): void;
}

interface Press {
  source: DragSource;
  pointerId: number;
  touch: boolean;
  start: Point;
  /** From the middle of what was grabbed to the pointer; a row's preview is centred on it. */
  grab: Point;
  armed: boolean;
}

interface Session extends Press {
  middles: number[];
  tileHeight: number;
  target: DragTarget | null;
}

const ITEM = "[data-sidebar-item]";
const CLICK_AFTER_DRAG_MS = 50;

const sameTarget = (a: DragTarget | null, b: DragTarget | null) => JSON.stringify(a) === JSON.stringify(b);
const isRtl = () => document.documentElement.dir === "rtl";

/** Finds the drawn row or tile of a bot or room. */
export function sidebarItem(root: ParentNode | null, id: string): HTMLElement | null {
  return root?.querySelector<HTMLElement>(`[data-sidebar-item="${CSS.escape(id)}"]`) ?? null;
}

/** One pointer drag for the whole sidebar: pinning, unpinning, reordering the pins and reordering the list. It reads the
 * page to find where the pointer is and reports it; what is drawn and what is saved is the host's. */
export function createSidebarDrag(host: SidebarDragHost) {
  let press: Press | null = null;
  let session: Session | null = null;
  let point: Point = { x: 0, y: 0 };
  let preview: HTMLElement | null = null;
  let longPress: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let listening = new AbortController();

  const movePreview = () => {
    if (!preview || !session) return;
    preview.style.translate = `calc(${point.x - session.grab.x}px - 50%) calc(${point.y - session.grab.y}px - 50%)`;
  };

  const rowUnder = (list: HTMLElement, movable: readonly string[], moving: string): BotDrop | null => {
    const rows = [...list.querySelectorAll<HTMLElement>(ITEM)]
      .filter((row) => movable.includes(row.dataset.sidebarItem ?? "") && !row.closest("[inert]"))
      .map((row) => ({ botId: row.dataset.sidebarItem!, box: row.getBoundingClientRect() }));
    const row = rows.find(({ box }) => point.y < box.bottom) ?? rows.at(-1);
    if (!row || row.botId === moving) return null;
    return { botId: row.botId, place: botDropPlace(point.y - row.box.top, row.box.height) };
  };

  const placeInGrid = (drag: Session, area: HTMLElement, { left, width }: DOMRect, pins: readonly string[]): number => {
    const top = (area.querySelector("[data-pin-grid]") ?? area).getBoundingClientRect().top;
    const own = pins.indexOf(drag.source.id);
    const hole = drag.target?.zone === "pins" ? drag.target.index : own < 0 ? null : own;
    const count = own < 0 && hole !== null ? pins.length + 1 : pins.length;
    return pinPlaceAt(point, { left, top, width }, drag.tileHeight, { count, hole }, isRtl());
  };

  const targetNow = (drag: Session): DragTarget | null => {
    const root = host.root();
    const { pins, movable } = host.items();
    const scroller = root?.querySelector<HTMLElement>("[data-sidebar-scroll]");
    const list = root?.querySelector<HTMLElement>("[data-sidebar-list]");
    const area = root?.querySelector<HTMLElement>("[data-sidebar-pins]");
    const fromList = drag.source.from === "list";
    if (area) {
      const opening = area.dataset.sidebarPins === "empty" ? area.closest("[data-sidebar-pin-area]") : null;
      const box = (opening ?? area).getBoundingClientRect();
      const firstRow = list?.querySelector(ITEM)?.getBoundingClientRect();
      const listTop = firstRow ? Math.max(firstRow.top, scroller?.getBoundingClientRect().top ?? firstRow.top) : null;
      if (contains(pinZone(box, { fromList, listTop }), point)) {
        const index = area.dataset.sidebarPins === "column" ? pinRowAt(point.y - box.top, drag.middles) : placeInGrid(drag, area, box, pins);
        return { zone: "pins", index };
      }
    }
    if (!list || !scroller || !contains(scroller.getBoundingClientRect(), point)) return null;
    if (!fromList) return { zone: "list" };
    const row = movable.includes(drag.source.id) ? rowUnder(list, movable, drag.source.id) : null;
    return row && { zone: "row", ...row };
  };

  const retarget = (drag: Session) => {
    const target = targetNow(drag);
    if (sameTarget(target, drag.target)) return;
    drag.target = target;
    host.show({ source: drag.source, target, landing: false });
  };

  const tick = () => {
    if (!session) return;
    if (!host.items().has(session.source.id)) return stop();
    const scroller = host.root()?.querySelector<HTMLElement>("[data-sidebar-scroll]");
    if (scroller) {
      const step = autoScrollStep(point.y, scroller.getBoundingClientRect());
      if (step) scroller.scrollTop += step;
    }
    retarget(session);
    frame = requestAnimationFrame(tick);
  };

  const release = () => {
    clearTimeout(longPress);
    cancelAnimationFrame(frame);
    listening.abort();
    const root = host.root();
    const pointerId = press?.pointerId;
    press = null;
    session = null;
    if (pointerId !== undefined && root?.hasPointerCapture?.(pointerId)) root.releasePointerCapture(pointerId);
  };

  /** Ends the drag with nothing left to land: the bot is gone, or the sidebar is. */
  const stop = () => {
    const dragging = session !== null;
    release();
    if (dragging) host.show(null);
  };

  const finish = (drop: boolean) => {
    const drag = session;
    if (!drag) return release();
    if (drop) retarget(drag);
    const target = drop ? drag.target : null;
    release();
    host.drop(drag.source, target);
  };

  const begin = (from: Press) => {
    const root = host.root();
    if (!root) return release();
    const area = root.querySelector<HTMLElement>("[data-sidebar-pins]");
    const top = area?.getBoundingClientRect().top ?? 0;
    const others = [...(area?.querySelectorAll<HTMLElement>(ITEM) ?? [])].filter((item) => item.dataset.sidebarItem !== from.source.id);
    session = {
      ...from,
      middles: others.map((item) => {
        const box = item.getBoundingClientRect();
        return box.top + box.height / 2 - top;
      }),
      tileHeight: area?.querySelector<HTMLElement>(ITEM)?.offsetHeight ?? 0,
      target: null,
    };
    root.setPointerCapture?.(from.pointerId);
    const target = targetNow(session);
    session.target = target;
    host.show({ source: from.source, target, landing: false });
    frame = requestAnimationFrame(tick);
  };

  const swallowClick = () => {
    const swallowed = new AbortController();
    window.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); }, { capture: true, once: true, signal: swallowed.signal });
    window.addEventListener("pointerdown", () => swallowed.abort(), { capture: true, signal: swallowed.signal });
    setTimeout(() => swallowed.abort(), CLICK_AFTER_DRAG_MS);
  };

  /** Escape ended the drag with the button still down: letting it go must not click. */
  const swallowRelease = (pointerId: number) => {
    const waiting = new AbortController();
    const { signal } = waiting;
    window.addEventListener("pointerup", (event) => {
      if (event.pointerId !== pointerId) return;
      swallowClick();
      waiting.abort();
    }, { signal });
    for (const over of ["pointercancel", "pointerdown"]) window.addEventListener(over, () => waiting.abort(), { signal, capture: true });
  };

  const listen = (touch: boolean) => {
    listening = new AbortController();
    const { signal } = listening;
    window.addEventListener("pointermove", (event) => {
      if (event.pointerId !== press?.pointerId) return;
      point = { x: event.clientX, y: event.clientY };
      if (session) return movePreview();
      if (!pastThreshold(press.start, point)) return;
      if (press.armed) begin(press);
      else release();
    }, { signal });
    window.addEventListener("pointerup", (event) => {
      if (event.pointerId !== press?.pointerId) return;
      if (session) swallowClick();
      finish(true);
    }, { signal });
    window.addEventListener("pointercancel", () => finish(false), { signal });
    window.addEventListener("blur", () => finish(false), { signal });
    host.root()?.addEventListener("lostpointercapture", () => finish(false), { signal });
    window.addEventListener("keydown", (event) => {
      if (!session || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      swallowRelease(session.pointerId);
      finish(false);
    }, { signal, capture: true });
    window.addEventListener("contextmenu", (event) => {
      if (!session) return release();
      event.preventDefault();
      event.stopPropagation();
    }, { signal, capture: true });
    for (const native of ["selectstart", "dragstart"]) window.addEventListener(native, (event) => event.preventDefault(), { signal });
    if (touch) window.addEventListener("touchmove", (event) => { if (press?.armed && event.cancelable) event.preventDefault(); }, { signal, passive: false });
  };

  return {
    /** A pointer went down somewhere in the sidebar. */
    down(event: Pick<PointerEvent, "button" | "pointerId" | "pointerType" | "clientX" | "clientY" | "target">) {
      if (press || event.button !== 0 || !host.items().enabled || !(event.target instanceof Element)) return;
      const item = event.target.closest<HTMLElement>(ITEM);
      if (!item || item.ariaBusy === "true" || event.target.closest("input")) return;
      const from = item.closest("[data-sidebar-pins]") ? "pins" : "list";
      const box = item.getBoundingClientRect();
      const tile = item.closest('[data-sidebar-pins="grid"]') !== null;
      const touch = event.pointerType === "touch";
      point = { x: event.clientX, y: event.clientY };
      press = {
        source: { id: item.dataset.sidebarItem!, from },
        pointerId: event.pointerId,
        touch,
        start: point,
        grab: tile ? { x: point.x - box.left - box.width / 2, y: point.y - box.top - box.height / 2 } : { x: 0, y: 0 },
        armed: !touch,
      };
      if (touch) longPress = setTimeout(() => { if (press) press.armed = true; }, LONG_PRESS_MS);
      listen(touch);
    },
    /** The preview is on the page, or left it. */
    attach(element: HTMLElement | null) {
      preview = element;
      movePreview();
    },
    stop,
  };
}
