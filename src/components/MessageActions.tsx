import { createContext, use, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, Copy, Ellipsis, Reply, X } from "lucide-react";
import { popoverClosesOnKey, usePopoverDismiss } from "@/hooks/use-popover-dismiss";
import { cn } from "@/lib/cn";
import { useCopyFeedback } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import { MENU_SHEET } from "./menu-recipe";
import { ACTION_ICON, MESSAGE_ROW, messageActionClass, type MessageMenuItem } from "./message-action";
import { keepsNativeMenu, MessageContextMenu, selectedTextIn, type MessageBasics } from "./MessageContextMenu";
import { IconButton } from "./ui/IconButton";
import { MenuItem } from "./ui/MenuItem";
import { StreamingReplyContext } from "@/state/live-reply";

/** Whether the chat's turn is running, apart from the row values every message reads: a turn starting or ending
 * re-renders only the few rows that show it, not every message. */
export const ChatBusyContext = createContext(false);

const INTERACTIVE = "a, button, input, textarea, select, summary, label, [role=button], [contenteditable=true]";
const LONG_PRESS_MS = 450;
const MENU_VIEW_MARGIN = 8;

/** Pixel floor a downward menu must stay above: the closest composer dock, else the window. */
export function menuViewFloor(from: Element | null, viewportHeight?: number): number {
  const view = viewportHeight ?? (typeof window !== "undefined" ? window.innerHeight : 0);
  const box = from?.closest("[data-glass-frame]")?.querySelector(".chat-column-dock")?.getBoundingClientRect();
  const floor = box && box.height > 0 ? Math.min(box.top, view) : view;
  return floor - MENU_VIEW_MARGIN;
}

export function menuOpensAbove(downFrom: number, upFrom: number, height: number, floor: number, ceiling = MENU_VIEW_MARGIN): boolean {
  return downFrom + height > floor && upFrom - height > ceiling;
}

function focusVisible(target: EventTarget | null): boolean {
  try {
    return target instanceof Element && target.matches(":focus-visible");
  } catch {
    return false;
  }
}

/** The left and right edges the menu can be seen between: the window, cut to the nearest ancestor that clips sideways. */
function menuRoom(from: Element | null): { left: number; right: number } {
  for (let node = from?.parentElement; node; node = node.parentElement) {
    if (!["hidden", "clip", "auto", "scroll"].includes(getComputedStyle(node).overflowX)) continue;
    const box = node.getBoundingClientRect();
    return { left: Math.max(0, box.left), right: Math.min(window.innerWidth, box.right) };
  }
  return { left: 0, right: window.innerWidth };
}

export function MessageActions({
  side,
  forceOpen = false,
  className,
  menu: items = [],
  basics,
  children,
}: {
  side: "user" | "bot";
  forceOpen?: boolean;
  className?: string;
  menu?: MessageMenuItem[];
  /** With these, a right click on the row opens the whole menu at the pointer. */
  basics?: MessageBasics;
  children?: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLElement | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pointerMenu, setPointerMenu] = useState<{ x: number; y: number; selected: string } | null>(null);
  // use() may run conditionally: a closed menu has no reason to follow the turn.
  const busy = (menuOpen || pointerMenu) && items.some((item) => item.idleOnly) ? use(ChatBusyContext) : false;
  const menu = busy ? items.filter((item) => !item.idleOnly) : items;
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [menuAbove, setMenuAbove] = useState(false);
  const [menuFlipped, setMenuFlipped] = useState(false);
  const mirrored = side === "user";
  const streaming = use(StreamingReplyContext);
  const offersMenu = useRef(false);
  offersMenu.current = Boolean(basics) && !streaming;
  const shown = !streaming && (forceOpen || menuOpen || hovered || keyboardFocus || tapped);

  useEffect(() => {
    const row = rootRef.current?.closest<HTMLElement>(`[${MESSAGE_ROW}]`) ?? rootRef.current;
    rowRef.current = row;
    if (!row) return;
    let press: { x: number; y: number; at: number; timer: ReturnType<typeof setTimeout> } | null = null;
    const enter = (event: PointerEvent) => { if (event.pointerType !== "touch") setHovered(true); };
    const leave = (event: PointerEvent) => { if (event.pointerType !== "touch") setHovered(false); };
    const focusIn = (event: FocusEvent) => setKeyboardFocus(focusVisible(event.target));
    const focusOut = (event: FocusEvent) => {
      if (event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return;
      setKeyboardFocus(false);
    };
    const inside = (target: EventTarget | null) => target instanceof Element && Boolean(rootRef.current?.contains(target));
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || inside(event.target)) return;
      if (press) clearTimeout(press.timer);
      press = { x: event.clientX, y: event.clientY, at: Date.now(), timer: setTimeout(() => setTapped(true), LONG_PRESS_MS) };
    };
    const move = (event: PointerEvent) => {
      if (!press || event.pointerType !== "touch") return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) {
        clearTimeout(press.timer);
        press = null;
      }
    };
    const cancel = () => {
      if (press) clearTimeout(press.timer);
      press = null;
    };
    const up = (event: PointerEvent) => {
      if (!press || event.pointerType !== "touch") return;
      clearTimeout(press.timer);
      const quick = Date.now() - press.at < LONG_PRESS_MS;
      press = null;
      if (!quick || (event.target instanceof Element && event.target.closest(INTERACTIVE))) return;
      if (window.getSelection()?.toString()) return;
      setTapped((value) => !value);
    };
    let touched = false;
    const pointed = (event: PointerEvent) => { touched = event.pointerType === "touch"; };
    const context = (event: MouseEvent) => {
      if (!offersMenu.current || touched || event.defaultPrevented || inside(event.target) || keepsNativeMenu(event)) return;
      event.preventDefault();
      setMenuOpen(false);
      setPointerMenu({ x: event.clientX, y: event.clientY, selected: selectedTextIn(row) });
    };
    row.addEventListener("pointerdown", pointed);
    row.addEventListener("contextmenu", context);
    row.addEventListener("pointerenter", enter);
    row.addEventListener("pointerleave", leave);
    row.addEventListener("focusin", focusIn);
    row.addEventListener("focusout", focusOut);
    row.addEventListener("pointerdown", down);
    row.addEventListener("pointermove", move);
    row.addEventListener("pointerup", up);
    row.addEventListener("pointercancel", cancel);
    return () => {
      if (press) clearTimeout(press.timer);
      row.removeEventListener("pointerdown", pointed);
      row.removeEventListener("contextmenu", context);
      row.removeEventListener("pointerenter", enter);
      row.removeEventListener("pointerleave", leave);
      row.removeEventListener("focusin", focusIn);
      row.removeEventListener("focusout", focusOut);
      row.removeEventListener("pointerdown", down);
      row.removeEventListener("pointermove", move);
      row.removeEventListener("pointerup", up);
      row.removeEventListener("pointercancel", cancel);
    };
  }, []);

  usePopoverDismiss(tapped && !menuOpen, rowRef, () => setTapped(false));
  usePopoverDismiss(menuOpen, rootRef, () => {
    setMenuOpen(false);
    if (rootRef.current?.contains(document.activeElement)) moreRef.current?.focus();
  });

  useLayoutEffect(() => {
    if (!menuOpen) return;
    const menuBox = menuRef.current?.getBoundingClientRect();
    const more = moreRef.current?.getBoundingClientRect();
    if (menuBox && more) setMenuAbove(menuOpensAbove(more.bottom + 4, more.top - 4, menuBox.height, menuViewFloor(rootRef.current, window.innerHeight)));
    const rowBox = rootRef.current?.getBoundingClientRect();
    if (menuBox && rowBox) {
      const rtl = getComputedStyle(rootRef.current!).direction === "rtl";
      const room = menuRoom(rootRef.current);
      const fitsRight = rowBox.left + menuBox.width <= room.right - 8;
      const fitsLeft = rowBox.right - menuBox.width >= room.left + 8;
      const fitsStart = rtl ? fitsLeft : fitsRight;
      const fitsEnd = rtl ? fitsRight : fitsLeft;
      setMenuFlipped(mirrored ? !fitsEnd && fitsStart : !fitsStart && fitsEnd);
    }
    menuRef.current?.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)")?.focus();
  }, [menuOpen]);

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? index + 1 : event.key === "ArrowUp" ? index - 1 : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : null;
    if (next === null || !items.length) {
      if (event.key === "Tab") setMenuOpen(false);
      return;
    }
    event.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  };

  return (
    <div
      ref={rootRef}
      className={cn(
        "message-tray relative flex items-center gap-0.5 self-center transition-opacity duration-fast sm:sticky sm:top-[calc(var(--glass-top,0px)+0.5rem)] sm:bottom-32 sm:w-0",
        mirrored && "flex-row-reverse",
        Boolean(basics?.message.reactions?.length) && (mirrored ? "sm:me-2.5" : "sm:ms-2.5"),
        shown ? "opacity-100" : "pointer-events-none opacity-0 max-sm:absolute max-sm:start-0 max-sm:top-0",
        className,
      )}
      data-testid="message-actions"
      inert={streaming || undefined}
      data-shown={shown ? "true" : undefined}
      onKeyDown={(event) => {
        if (menuOpen || forceOpen || !popoverClosesOnKey(event.nativeEvent) || !keyboardFocus) return;
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      {children}
      {menu.length > 0 && (
        <IconButton
          ref={moreRef}
          onClick={() => setMenuOpen((value) => !value)}
          label={t("chat.messageActions")}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          size="sm"
          className={cn("shrink-0 rounded-md text-ink-tertiary", menuOpen && "bg-fill text-ink")}
          icon={<Ellipsis {...ACTION_ICON} aria-hidden="true" />}
        />
      )}
      {menuOpen && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t("chat.messageActions")}
          onKeyDown={moveFocus}
          className={cn(
            "absolute z-40 min-w-52 max-w-[calc(100vw-2rem)] overflow-hidden", MENU_SHEET,
            menuAbove ? "bottom-full mb-1" : "top-full mt-1",
            mirrored !== menuFlipped ? "end-0" : "start-0",
          )}
        >
          {menu.map((item) => (
            <MenuItem
              key={item.key}
              disabled={item.disabled}
              title={item.title}
              onClick={() => {
                item.onSelect();
                setMenuOpen(false);
                moreRef.current?.focus();
              }}
              icon={item.icon}
              label={item.label}
            />
          ))}
        </div>
      )}
      {pointerMenu && basics && (
        <MessageContextMenu at={pointerMenu} basics={basics} selected={pointerMenu.selected} items={menu} onClose={() => setPointerMenu(null)} />
      )}
    </div>
  );
}

export function ReplyAction({ onReply }: { onReply: () => void }) {
  return (
    <button type="button" onClick={onReply} aria-label={t("chat.replyToMessage")} title={t("chat.reply")} className={messageActionClass}>
      <Reply {...ACTION_ICON} aria-hidden="true" />
    </button>
  );
}

export function CopyButton({ text }: { text: string }) {
  const { state, copy } = useCopyFeedback(text);
  const label = t(state === "copied" ? "chat.copyMessageDone" : state === "failed" ? "chat.copyMessageFailed" : "chat.copyMessage");
  return (
    <button
      onClick={copy}
      aria-label={label}
      title={label}
      className={cn(
        messageActionClass,
        "opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100",
        state !== "idle" && "opacity-100",
      )}
    >
      {state === "copied" ? <Check {...ACTION_ICON} className="text-success" /> : state === "failed" ? <X {...ACTION_ICON} className="text-danger" /> : <Copy {...ACTION_ICON} />}
    </button>
  );
}
