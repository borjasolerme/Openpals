import { useCallback, useEffect, useRef, useState, type AnimationEvent, type ComponentProps, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

export interface DialogProps {
  open: boolean;
  /** Escape and a click on the scrim. */
  onClose: () => void;
  /** Focused on open, and again whenever `busy` clears; the panel itself otherwise. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Focused on close when the element that opened the dialog has gone. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** While busy the panel holds focus, so a key press cannot reach a disabled button. */
  busy?: boolean;
  /** `close` is `onClose` after a phone sheet has slid away; a Cancel or X button calls it instead of `onClose`. */
  children: (panelRef: RefObject<HTMLDivElement | null>, close: () => void) => ReactNode;
}

const focusable = (panel: HTMLElement | null) => panel?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]");

/** A phone-width window, where a modal is a bottom sheet that slides unless motion is reduced. */
export const SLIDING_SHEET = "(width < 40rem) and (prefers-reduced-motion: no-preference)";
export const SHEET_OUT = "sheet-out";
/** Closes a sheet whose exit animation never reports its end (a background tab runs no animations). */
const EXIT_FALLBACK_MS = 1_000;

function sheetSlides(): boolean {
  if (document.documentElement.dataset.reducedMotion === "true") return false;
  return window.matchMedia?.(SLIDING_SHEET).matches ?? false;
}

/**
 * Closing a modal that is a sliding phone sheet: `close` plays the sheet's exit, then calls `onClose`; anywhere else it
 * calls `onClose` at once. Spread `frameProps` on the element carrying `sheet-frame`.
 */
export function useSheetClose(onClose: () => void) {
  const [closing, setClosing] = useState(false);
  const latest = useRef(onClose);
  latest.current = onClose;
  const finish = useCallback(() => {
    setClosing(false);
    latest.current();
  }, []);
  const close = useCallback(() => {
    if (sheetSlides()) setClosing(true);
    else latest.current();
  }, []);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(finish, EXIT_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [closing, finish]);
  const onAnimationEnd = (event: AnimationEvent<HTMLElement>) => {
    if (closing && event.animationName === SHEET_OUT) finish();
  };
  return { closing, close, frameProps: { "data-sheet-closing": closing ? "" : undefined, inert: closing, onAnimationEnd } };
}

/**
 * A modal dialog: portalled to <body> (a translated ancestor would otherwise become its containing block), focus kept
 * inside it, Escape and the scrim close it, and focus returns to its opener. On a phone it is a bottom sheet.
 */
export function Dialog({ open, onClose, initialFocusRef, returnFocusRef, busy = false, children }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { close, frameProps } = useSheetClose(onClose);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const controls = focusable(panelRef.current);
      if (!controls?.length) { event.preventDefault(); panelRef.current?.focus(); return; }
      const first = controls[0]!;
      const last = controls[controls.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const target = opener?.isConnected && opener !== document.body ? opener : returnFocusRef?.current;
      target?.focus();
    };
  }, [open, returnFocusRef, close]);

  useEffect(() => {
    if (!open) return;
    if (busy || !initialFocusRef?.current) panelRef.current?.focus();
    else initialFocusRef.current.focus();
  }, [open, busy, initialFocusRef]);

  if (!open) return null;
  return createPortal(
    <div className="sheet-frame fixed inset-0 z-50 flex items-center justify-center p-6" {...frameProps}>
      <div aria-hidden="true" className="ui-scrim absolute inset-0" onMouseDown={close} />
      {children(panelRef, close)}
    </div>,
    document.body,
  );
}

/** The dialog's surface: the menu tone on a hairline, 420px wide unless told otherwise, scrolling when taller than the
 * window. On a phone it is a sheet that rises from the bottom edge, clear of the home indicator. */
export function DialogPanel({ className, role = "dialog", ...props }: ComponentProps<"div">) {
  return <div role={role} tabIndex={-1} aria-modal="true" className={cn("ui-modal sheet relative max-h-full w-full max-w-105 overflow-y-auto p-5 shadow-lg outline-none", className)} {...props} />;
}

/** The dialog's actions, at its end: the way out first, the confirming action last. */
export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mt-5 flex flex-wrap justify-end gap-2", className)} {...props} />;
}
