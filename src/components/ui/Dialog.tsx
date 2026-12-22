import { createContext, use, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { reducedMotion } from "@/lib/reduced-motion";
import { IconButton } from "./IconButton";

export interface DialogProps {
  open: boolean;
  /** Escape and a click on the scrim. */
  onClose: () => void;
  /** Focused on open, and again whenever `busy` clears; the panel itself otherwise. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Focused on close when the element that opened the dialog has gone. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** While busy the panel holds focus, so a key press cannot reach a disabled button, and neither Escape nor the scrim closes it. */
  busy?: boolean;
  /** `close` is `onClose` after the panel has left the screen; a Cancel or X button calls it instead of `onClose`. */
  children: (panelRef: RefObject<HTMLDivElement | null>, close: () => void) => ReactNode;
}

const focusable = (panel: HTMLElement | null) => panel?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]");

/** The animations styles.css plays when a dialog leaves: a sheet on a phone, a panel anywhere else. */
export const EXITS: readonly string[] = ["sheet-out", "dialog-out"];
/** Closes a dialog whose exit never ends: a background tab runs no animations. */
const EXIT_FALLBACK_MS = 1_000;
const HEIGHT_GLIDE_MS = 200;

const isExit = (animation: Animation) => "animationName" in animation && typeof animation.animationName === "string" && EXITS.includes(animation.animationName);

/**
 * `close` plays the dialog's exit, then calls `onClose`; with no exit to play it calls it at once. Spread `frameProps`
 * on the element carrying `sheet-frame`.
 */
export function useSheetClose(onClose: () => void) {
  const [closing, setClosing] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const latest = useRef(onClose);
  latest.current = onClose;
  const close = useCallback(() => setClosing(true), []);
  useLayoutEffect(() => {
    if (!closing) return;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setClosing(false);
      latest.current();
    };
    const exit = reducedMotion() ? undefined : frameRef.current?.getAnimations?.({ subtree: true }).find(isExit);
    if (!exit) {
      finish();
      return;
    }
    exit.addEventListener("finish", finish);
    const timer = window.setTimeout(finish, EXIT_FALLBACK_MS);
    return () => {
      done = true;
      window.clearTimeout(timer);
    };
  }, [closing]);
  return { closing, close, frameProps: { ref: frameRef, "data-sheet-closing": closing ? "" : undefined, inert: closing } };
}

/** Only the dialog on top answers Escape and Tab. */
const openDialogs: object[] = [];

/** When what the panel holds changes, its height glides to the new one. */
function useHeightGlide(panelRef: RefObject<HTMLDivElement | null>) {
  const height = useRef<number | null>(null);
  const glide = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) {
      height.current = null;
      return;
    }
    const from = glide.current?.playState === "running" ? panel.offsetHeight : height.current;
    glide.current?.cancel();
    const to = panel.offsetHeight;
    height.current = to;
    if (from === null || from === to || reducedMotion()) return;
    glide.current = panel.animate([{ height: `${from}px`, overflow: "hidden" }, { height: `${to}px`, overflow: "hidden" }], { duration: HEIGHT_GLIDE_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  });
}

/**
 * A modal dialog: portalled to <body> (a translated ancestor would otherwise become its containing block), focus kept
 * inside it, Escape and the scrim close it, and focus returns to its opener. On a phone it is a bottom sheet.
 */
export function Dialog({ open, onClose, initialFocusRef, returnFocusRef, busy = false, children }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { close, frameProps } = useSheetClose(onClose);
  const held = useRef(busy);
  held.current = busy;
  const dismiss = useCallback(() => { if (!held.current) close(); }, [close]);
  useHeightGlide(panelRef);
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || openDialogs.at(-1) !== panelRef) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
      return;
    }
    if (event.key !== "Tab") return;
    event.stopPropagation();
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
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openDialogs.push(panelRef);
    const onStrayEscape = (event: KeyboardEvent) => {
      const focusLost = !(event.target instanceof Element) || event.target === document.body;
      if (event.key !== "Escape" || !focusLost || openDialogs.at(-1) !== panelRef) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    };
    window.addEventListener("keydown", onStrayEscape, true);
    return () => {
      openDialogs.splice(openDialogs.indexOf(panelRef), 1);
      window.removeEventListener("keydown", onStrayEscape, true);
      const target = opener?.isConnected && opener !== document.body ? opener : returnFocusRef?.current;
      target?.focus();
    };
  }, [open, returnFocusRef, dismiss]);

  useEffect(() => {
    if (!open) return;
    if (busy || !initialFocusRef?.current) panelRef.current?.focus();
    else initialFocusRef.current.focus();
  }, [open, busy, initialFocusRef]);

  if (!open) return null;
  return createPortal(
    <div className="sheet-frame fixed inset-0 z-50 flex items-center justify-center p-6" onKeyDown={onKeyDown} {...frameProps}>
      <div aria-hidden="true" className="ui-scrim absolute inset-0" onMouseDown={dismiss} />
      {children(panelRef, close)}
    </div>,
    document.body,
  );
}

const TitleId = createContext<string | undefined>(undefined);

/** sm 320px, a question · md 440px · lg 560px, a form · xl 900px, two columns. */
const PANEL_WIDTH = { sm: "max-w-80", md: "max-w-110", lg: "max-w-140", xl: "max-w-225" } as const;

export interface DialogPanelProps extends ComponentProps<"div"> {
  size?: keyof typeof PANEL_WIDTH;
}

/** The dialog's surface: a `DialogHeader`, a `DialogBody` that scrolls when the window is short, and a `DialogFooter`.
 * The header's title names it; a panel without one needs an `aria-label`. */
export function DialogPanel({ size = "md", role = "dialog", className, children, ...props }: DialogPanelProps) {
  const titleId = useId();
  return (
    <TitleId value={titleId}>
      <div role={role} tabIndex={-1} aria-modal="true" aria-labelledby={props["aria-label"] ? undefined : titleId}
        className={cn("ui-modal sheet relative flex max-h-[min(700px,100%)] w-full flex-col overflow-hidden text-ink outline-none [--sheet-pad-end:0px]", PANEL_WIDTH[size], className)} {...props}>
        {children}
      </div>
    </TitleId>
  );
}

/** The round close button in the dialog's top corner. */
export function DialogClose({ onClick, disabled, label = t("common.close") }: { onClick: () => void; disabled?: boolean; label?: string }) {
  return <IconButton size="lg" label={label} disabled={disabled} onClick={onClick} className="absolute end-4 top-4" icon={<X size={16} />} />;
}

export interface DialogHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Shows the close button; leave it out where the footer already holds the way out of a question. */
  onClose?: () => void;
  closeLabel?: string;
  closeDisabled?: boolean;
  /** What stays in place above the scrolling body, as a search field. */
  children?: ReactNode;
}

export function DialogHeader({ title, description, onClose, closeLabel, closeDisabled, children }: DialogHeaderProps) {
  return (
    <header className="shrink-0 px-6 pb-4 pt-5">
      <div className={cn(onClose && "pe-8")}>
        <h2 id={use(TitleId)} className="text-pretty text-xl font-medium">{title}</h2>
        {description && <p className="mt-1 text-pretty text-base text-ink-secondary">{description}</p>}
      </div>
      {onClose && <DialogClose onClick={onClose} disabled={closeDisabled} label={closeLabel} />}
      {children}
    </header>
  );
}

export function DialogBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-6 pb-5", className)} {...props} />;
}

/** The dialog's actions: the way out first, the confirming action last. */
export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 flex-wrap items-center justify-end gap-2 px-6 pb-5", className)} {...props} />;
}
