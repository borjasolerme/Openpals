import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { reducedMotion } from "@/lib/reduced-motion";
import { planBotDrop, stepBot } from "@/lib/sidebar-bot-drop";
import { placeAt } from "@/lib/sidebar-drag";
import { createSidebarDrag, sidebarItem, type DragSource, type DragTarget, type SidebarDrag } from "@/lib/sidebar-drag-session";
import type { StoreRef } from "@/state/store-ref-context";
import type { Action, Bot, Group } from "@/state/store-types";
import { saveBotOrder, savePins } from "./bot-order";
import { PIN_SPRING } from "./pin-motion";

const LANDING = { duration: 300, easing: "cubic-bezier(0.25, 1.15, 0.4, 1)" } as const;
const PUT_AWAY = { duration: 100, easing: "ease-out" } as const;
const COLUMN_SCALE = 0.6;

export interface DragItems {
  enabled: boolean;
  /** In the order shown. */
  pins: readonly (Bot | Group)[];
  /** The list's bots in their saved order; empty when this person may not reorder them. */
  movable: readonly Bot[];
}

function focusSidebarItem(root: HTMLElement | null, id: string): void {
  requestAnimationFrame(() => sidebarItem(root, id)?.focus({ preventScroll: true }));
}

/** The pins as they are drawn during a drag: in the order a drop on them would leave, and one held elsewhere keeping its place. */
export function pinsDuringDrag(pins: readonly string[], drag: SidebarDrag | null): string[] {
  if (!drag || drag.landing) return [...pins];
  const { source, target } = drag;
  return target?.zone === "pins" ? placeAt(pins, source.id, target.index) : [...pins];
}

/** Dragging bots and rooms about the sidebar, and Alt+arrows: pin, unpin, reorder the pins, reorder the list. */
export function useSidebarDrag({ sidebarRef, items, store, dispatch, announce, preview }: {
  sidebarRef: RefObject<HTMLElement | null>;
  items: DragItems;
  store: StoreRef;
  dispatch: Dispatch<Action>;
  announce: (text: string) => void;
  /** What the pointer carries: the item as a tile. */
  preview: (item: Bot | Group) => ReactNode;
}) {
  const [drag, setDrag] = useState<SidebarDrag | null>(null);
  const shown = useRef<SidebarDrag | null>(null);
  const setShown = (next: SidebarDrag | null) => {
    shown.current = next;
    setDrag(next);
  };
  const latest = useRef({ items, announce, dispatch, store });
  latest.current = { items, announce, dispatch, store };
  const session = useRef<ReturnType<typeof createSidebarDrag> | null>(null);

  const find = (id: string): Bot | Group | undefined => {
    const { bots, groups } = latest.current.store.state();
    return bots.find((bot) => bot.id === id) ?? groups.find((group) => group.id === id);
  };
  const say = (id: string, target: DragTarget | null, started: boolean) => {
    const name = find(id)?.name ?? "";
    const { pins } = latest.current.items;
    const count = pins.some((pin) => pin.id === id) ? pins.length : pins.length + 1;
    latest.current.announce(
      started ? t("sidebar.drag.pickedUp", { name })
        : target?.zone === "pins" ? t("sidebar.drag.overPins", { name, position: target.index + 1, count })
          : target?.zone === "list" ? t("sidebar.drag.overList", { name })
            : target ? t("sidebar.drag.overRow", { name, other: find(target.botId)?.name ?? "" })
              : t("sidebar.drag.overNothing", { name }),
    );
  };
  const sayMoved = (id: string, order: readonly string[]) =>
    latest.current.announce(t("sidebar.section.moved", { name: find(id)?.name ?? "", position: order.indexOf(id) + 1, count: order.length }));

  const arrange = (id: string, index: number) => {
    const before = latest.current.items.pins.map((pin) => pin.id);
    const order = placeAt(before, id, index);
    if (order.every((other, position) => other === before[position])) return;
    void savePins(latest.current.dispatch, latest.current.store.state(), { pinned: order });
    if (before.includes(id)) sayMoved(id, order);
    else latest.current.announce(t("sidebar.drag.pinned", { name: find(id)?.name ?? "", position: order.indexOf(id) + 1, count: order.length }));
  };
  const reorder = (id: string, order: string[] | null) => {
    if (!order) return;
    saveBotOrder(latest.current.dispatch, latest.current.store.state().bots, order);
    sayMoved(id, order);
  };
  const movableIds = () => latest.current.items.movable.map((bot) => bot.id);

  const drop = (source: DragSource, target: DragTarget | null) => {
    const name = find(source.id)?.name ?? "";
    if (!target) latest.current.announce(t("sidebar.drag.cancelled", { name }));
    else if (target.zone === "pins") arrange(source.id, target.index);
    else if (target.zone === "row") reorder(source.id, planBotDrop(movableIds(), source.id, target));
    else {
      void savePins(latest.current.dispatch, latest.current.store.state(), { pinned: [], unpinned: [source.id] });
      latest.current.announce(t("sidebar.drag.unpinned", { name }));
    }
    setShown({ source, target, landing: true });
    focusSidebarItem(sidebarRef.current, source.id);
  };

  session.current ??= createSidebarDrag({
    root: () => sidebarRef.current,
    items: () => {
      const { enabled, pins } = latest.current.items;
      return { enabled, pins: pins.map((pin) => pin.id), movable: movableIds(), has: (id) => find(id) !== undefined };
    },
    show: (next) => {
      if (next) say(next.source.id, next.target, !shown.current || shown.current.landing);
      setShown(next);
    },
    drop,
  });
  useEffect(() => () => session.current?.stop(), []);

  const carried = drag && find(drag.source.id);
  return {
    drag,
    onPointerDown: session.current.down,
    /** Alt+arrow on a row or tile. */
    step(id: string, direction: -1 | 1) {
      const index = latest.current.items.pins.findIndex((pin) => pin.id === id);
      const next = index + direction;
      if (index < 0) reorder(id, stepBot(movableIds(), id, direction));
      else if (next >= 0 && next < latest.current.items.pins.length) arrange(id, next);
      focusSidebarItem(sidebarRef.current, id);
    },
    preview: drag && carried && (
      <DragPreview drag={drag} sidebarRef={sidebarRef} attach={session.current.attach} onLanded={() => { if (shown.current?.landing) setShown(null); }}>
        {preview(carried)}
      </DragPreview>
    ),
  };
}

function DragPreview({ drag, sidebarRef, attach, onLanded, children }: {
  drag: SidebarDrag;
  sidebarRef: RefObject<HTMLElement | null>;
  attach: (element: HTMLElement | null) => void;
  onLanded: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { landing, source, target } = drag;
  useLayoutEffect(() => {
    attach(ref.current);
    return () => attach(null);
  }, []);
  useLayoutEffect(() => {
    if (!landing) return;
    const element = ref.current;
    if (!element?.animate || reducedMotion() || target?.zone === "list") return onLanded();
    const area = sidebarRef.current?.querySelector<HTMLElement>("[data-sidebar-pins]");
    const slot = sidebarItem(area ?? null, source.id)?.getBoundingClientRect();
    const column = area?.dataset.sidebarPins === "column";
    const flight = slot
      ? element.animate({
        translate: [element.style.translate, `calc(${slot.left + slot.width / 2}px - 50%) calc(${slot.top + slot.height / 2}px - 50%)`],
        ...(column ? { scale: [1, COLUMN_SCALE], opacity: [1, 0] } : {}),
      }, { ...(source.from === "pins" ? LANDING : PIN_SPRING), fill: "forwards" })
      : element.animate({ opacity: [1, 0] }, { ...PUT_AWAY, fill: "forwards" });
    flight.onfinish = onLanded;
    return () => flight.cancel();
  }, [landing]);
  const lift = "duration-base motion-reduce:transition-none starting:scale-100";
  const easing = { transitionTimingFunction: PIN_SPRING.easing };
  return createPortal(
    <div ref={ref} aria-hidden="true" data-sidebar-drag-preview="" className="pointer-events-none fixed left-0 top-0 z-50 w-20">
      <span style={easing} className={cn(
        "absolute inset-0 rounded-xl bg-composer shadow-popup transition-[opacity,scale] starting:opacity-0", lift,
        landing ? "scale-100 opacity-0" : "scale-104",
      )} />
      <div style={easing} className={cn("relative transition-[scale]", lift, landing ? "scale-100" : "scale-104")}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
