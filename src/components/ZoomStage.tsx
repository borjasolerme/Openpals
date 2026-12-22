import { Download, Scan, X, ZoomIn, ZoomOut } from "lucide-react";
import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { usePanZoom } from "@/hooks/use-pan-zoom";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { Dialog } from "./ui/Dialog";
import { RoundButton } from "./ui/RoundButton";

const MAX_ZOOM = 8;
const DOUBLE_CLICK_ZOOM = 2;

/** A dark layer over the whole window, closed by Escape, its round button or a press beside what it shows. */
export function StageLayer({ label, onClose, onKeyDown, viewportRef, className, controls, children }: {
  label: string;
  onClose: () => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  viewportRef?: (viewport: HTMLElement | null) => void;
  className?: string;
  controls?: ReactNode;
  children: ReactNode;
}) {
  const pressedBeside = useRef(false);
  const beside = (event: PointerEvent | MouseEvent) => event.target === event.currentTarget;
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    onKeyDown?.(event);
  };
  return (
    <Dialog open onClose={onClose}>
      {(panelRef) => (
        <div ref={panelRef} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onKeyDown={handleKey}
          className="absolute inset-0 animate-fade-in bg-black/80 outline-none">
          <div ref={viewportRef} className={cn("absolute inset-0 flex items-center justify-center overflow-hidden px-4 py-18 [container-type:size] sm:px-8", className)}
            onPointerDown={(event) => { pressedBeside.current = beside(event); }}
            onClick={(event) => { if (pressedBeside.current && beside(event)) onClose(); }}>
            {children}
          </div>
          {controls}
          <RoundButton label={t("common.close")} icon={<X size={16} />} onClick={onClose} className="absolute end-4 top-4" />
        </div>
      )}
    </Dialog>
  );
}

function PillButton({ label, icon, off = false, onClick }: { label: string; icon: ReactNode; off?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} aria-disabled={off || undefined} onClick={onClick}
      className="flex size-8 items-center justify-center rounded-full text-white/80 transition-colors duration-fast hover:bg-white/15 hover:text-white aria-disabled:cursor-default aria-disabled:bg-transparent aria-disabled:text-white/35 touch:size-10">
      {icon}
    </button>
  );
}

export interface ZoomStageProps {
  label: string;
  onClose: () => void;
  max?: number;
  /** The content scrolls and its text can be selected, so only a pinch, the buttons and the keys zoom it. */
  scrollable?: boolean;
  download?: { label: string; save: () => void };
  /** The card's own size; without it the card takes its content's. */
  className?: string;
  children: ReactNode;
}

/** One thing from the chat on a card over the whole window, zoomed with the wheel, a pinch, the keys or the pill below it. */
export function ZoomStage({ label, onClose, max = MAX_ZOOM, scrollable = false, download, className, children }: ZoomStageProps) {
  const zoom = usePanZoom({ max, scrollable, doubleClickScale: DOUBLE_CLICK_ZOOM });
  return (
    <StageLayer label={label} onClose={onClose} onKeyDown={zoom.onKeyDown} viewportRef={zoom.viewportRef} controls={
      <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-0.5 rounded-full bg-black/70 p-1 ring-1 ring-white/15 backdrop-blur-sm">
        <PillButton label={t("document.zoomOut")} icon={<ZoomOut size={16} />} off={!zoom.zoomed} onClick={zoom.zoomOut} />
        <PillButton label={t("document.zoomIn")} icon={<ZoomIn size={16} />} off={zoom.scale >= max} onClick={zoom.zoomIn} />
        <PillButton label={t("stage.fit")} icon={<Scan size={16} />} off={!zoom.zoomed} onClick={zoom.reset} />
        {download && <PillButton label={download.label} icon={<Download size={16} />} onClick={download.save} />}
      </div>
    }>
      <div ref={zoom.contentRef} className={cn("chat-card max-h-full max-w-full p-6", className)}>{children}</div>
    </StageLayer>
  );
}
