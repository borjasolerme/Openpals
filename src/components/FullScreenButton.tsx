import { useCallback, useEffect, useRef, useState } from "react";
import { Hand, Maximize2 } from "lucide-react";
import { t } from "@/lib/i18n";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { COMPUTER_STAGE, COMPUTER_STAGE_SCREEN, ComputerStageBottom, ComputerStageButton, ComputerStageTop } from "./ComputerStage";
import { Button } from "./ui/Button";
import { Spinner } from "./ui/Spinner";
import { ErrorLine } from "./ui/ErrorLine";

/**
 * Full screen under the bot's screen. Without control it only watches: the bot keeps working and the picture fills
 * the window, with Take control as its own button. With control held it goes on into the live desktop, as before.
 */
export function FullScreenButton({ held, frame, name, disabled, takeDisabled, error, onTakeControl }: {
  held: boolean;
  /** The latest watched frame of the bot's screen. */
  frame: string | null;
  name: string;
  disabled: boolean;
  /** The overlay's Take control is off for the same reasons as the panel's own Take control. */
  takeDisabled: boolean;
  /** Why the last control request failed, shown over the picture so a refused Take control keeps watching. */
  error: string | null;
  /** Take control; `true` opens the live desktop full screen. */
  onTakeControl: (expand: boolean) => void;
}) {
  const [watching, setWatching] = useState(false);
  const stopWatching = useCallback(() => setWatching(false), []);

  // Once control is held the live desktop takes over; handing it back returns to the panel, not to this view.
  useEffect(() => {
    if (held) setWatching(false);
  }, [held]);

  return (
    <>
      <Button
        onClick={() => (held ? onTakeControl(true) : setWatching(true))}
        disabled={disabled}
        className="flex-auto whitespace-nowrap"
        title={t(held ? "computer.openLiveDesktop" : "computer.watchFullScreenTitle")}
      >
        <Maximize2 size={14} />
        {t("computer.fullScreen")}
      </Button>
      {watching && !held && (
        <WatchFullScreen
          frame={frame} name={name} takeDisabled={takeDisabled} error={error}
          onClose={stopWatching} onTakeControl={() => onTakeControl(true)}
        />
      )}
    </>
  );
}

const HINT_MS = 2500;
const SENDS_NOTHING = new Set(["Escape", "Tab", "Shift", "Control", "Alt", "Meta"]);

/** The watch-only view: Tab stays inside it, and focus goes back to Full screen when it closes. */
function WatchFullScreen({ frame, name, takeDisabled, error, onClose, onTakeControl }: {
  frame: string | null;
  name: string;
  takeDisabled: boolean;
  error: string | null;
  onClose: () => void;
  onTakeControl: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const exitRef = useRef<HTMLButtonElement>(null);
  const takeRef = useRef<HTMLButtonElement>(null);
  const [tried, setTried] = useState(false);
  const [hint, setHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (hintTimer.current) clearTimeout(hintTimer.current); }, []);
  const sayWatching = () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHint(true);
    hintTimer.current = setTimeout(() => setHint(false), HINT_MS);
  };
  useModalDialog(dialogRef, onClose);
  // After the dialog has noted Full screen as the place to return to, so autoFocus can't take that place.
  useEffect(() => exitRef.current?.focus(), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (!(event.target instanceof Node) || !dialogRef.current?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // A disabled button loses focus to the page, where Escape would no longer reach this view.
  useEffect(() => {
    const active = document.activeElement;
    if (takeDisabled && (active === takeRef.current || active === document.body)) dialogRef.current?.focus();
  }, [takeDisabled]);

  const label = t("computer.screenOf", { name });
  return (
    <div
      ref={dialogRef} tabIndex={-1} data-watch-full-screen role="dialog" aria-modal="true" aria-label={label} className={COMPUTER_STAGE}
      onKeyDown={(event) => {
        if (!(event.target instanceof HTMLButtonElement) && !SENDS_NOTHING.has(event.key)) sayWatching();
      }}
    >
      <ComputerStageTop label={label} status={t("computer.watchingBotWorks")} onExit={onClose} exitRef={exitRef} />
      <div className={COMPUTER_STAGE_SCREEN} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        {frame ? (
          <img src={frame} alt={label} onClick={sayWatching} className="absolute inset-0 m-auto max-h-full max-w-full rounded-lg" />
        ) : (
          <span role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-white/65">
            <Spinner size={16} />
            {t("computer.waitingFrame")}
          </span>
        )}
        <span role="status" className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          {hint && <span data-watch-hint className="rounded-full bg-black/80 px-3.5 py-2 text-sm text-white">{t("computer.watchOnlyHint")}</span>}
        </span>
      </div>
      <ComputerStageBottom>
        {tried && error && <ErrorLine className="w-full text-center text-white">{error}</ErrorLine>}
        <ComputerStageButton
          ref={takeRef}
          onClick={() => { setTried(true); onTakeControl(); }}
          disabled={takeDisabled}
          title={t("computer.takeControlTitle")}
        >
          <Hand size={14} aria-hidden="true" />
          {t("computer.takeControl")}
        </ComputerStageButton>
      </ComputerStageBottom>
    </div>
  );
}
