import { useState, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, Download, LoaderCircle, MessageCircle, Minus, Plus, RotateCcw, Search, X } from "lucide-react";

import type { useLocalFileSave } from "../AttachmentPreview";
import type { CommentRecipient } from "../CommentBox";
import { ELEVATED_CONTROL } from "../elevated";
import { useCaptionChrome } from "../DesktopCapabilities";
import { Button } from "../ui/Button";
import { RoundButton, roundButtonClass } from "../ui/RoundButton";
import type { StagePages } from "./stage-context";
import { cn } from "@/lib/cn";
import { ZOOM_MAX, ZOOM_MIN, zoomStep } from "@/lib/file-stage";
import { t } from "@/lib/i18n";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";

/** A viewer's own controls, sharing one raised capsule in the header. */
export function StagePill({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex h-9 shrink-0 items-center gap-0.5 rounded-full p-[3px]", ELEVATED_CONTROL, className)}>{children}</div>;
}

export function StagePillButton({ label, title = label, shortcut, pressed, disabled, onClick, children }: {
  label: string; title?: string; shortcut?: string; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode;
}) {
  return <Button variant="ghost" size="sm" aria-label={label} title={title} aria-keyshortcuts={shortcut} aria-pressed={pressed} disabled={disabled} onClick={onClick}
    className={cn("h-7.5 min-w-7.5 rounded-full px-1.5 tabular-nums", pressed ? "bg-fill text-ink" : "text-ink-secondary")}>
    {children}
  </Button>;
}

export function StageZoom({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  return <StagePill className="max-sm:hidden">
    <StagePillButton label={t("document.zoomOut")} shortcut="-" disabled={zoom <= ZOOM_MIN} onClick={() => onZoom(zoomStep(zoom, -1))}><Minus size={15} /></StagePillButton>
    <StagePillButton label={t("document.fitWidth")} shortcut="0" onClick={() => onZoom(1)}><span aria-live="polite" className="min-w-9 text-center">{Math.round(zoom * 100)}%</span></StagePillButton>
    <StagePillButton label={t("document.zoomIn")} shortcut="+" disabled={zoom >= ZOOM_MAX} onClick={() => onZoom(zoomStep(zoom, 1))}><Plus size={15} /></StagePillButton>
  </StagePill>;
}

/** "2 / 14": a click on it takes the page to go to. */
export function StagePageCounter({ pages }: { pages: StagePages }) {
  const [typed, setTyped] = useState<string | null>(null);
  const go = () => {
    const page = Number(typed);
    if (typed?.trim() && Number.isFinite(page)) pages.goTo(page);
    setTyped(null);
  };
  return <div className="flex shrink-0 items-center text-sm tabular-nums text-ink-tertiary">
    {typed === null
      ? <StagePillButton label={t("document.goToPage")} onClick={() => setTyped(String(pages.current))}>{pages.current} / {pages.total}</StagePillButton>
      : <form className="rounded-full bg-fill" onSubmit={(event) => { event.preventDefault(); go(); }}>
        <input autoFocus value={typed} inputMode="numeric" aria-label={t("document.goToPage")} onFocus={(event) => event.target.select()} onBlur={() => setTyped(null)}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setTyped(null); } }}
          className="h-7.5 w-14 bg-transparent px-2 text-center text-ink outline-none" />
      </form>}
  </div>;
}

export function CommentToggle({ on, hint, recipient, onToggle }: { on: boolean; /** Says how to comment until something is picked. */ hint: boolean; recipient: CommentRecipient | null; onToggle: () => void }) {
  const label = t(on ? "stage.commentDone" : "stage.comment");
  const keys = isMacPlatform() ? "⇧⌘C" : "Ctrl+Shift+C";
  const fill: CSSProperties | undefined = on ? recipient?.button.style : undefined;
  return <span className="relative flex shrink-0"><button type="button" aria-label={label} title={on ? undefined : `${label} (${keys})`} aria-pressed={on} aria-keyshortcuts={isMacPlatform() ? "Meta+Shift+C" : "Control+Shift+C"}
    onClick={onToggle} style={fill}
    className={cn("transition-[padding,background-color] duration-base ease-standard",
      on ? cn("flex h-9 min-w-9 items-center justify-center rounded-full ps-2.25 pe-3.25", recipient?.button.className ?? "bg-accent text-accent-ink") : cn(roundButtonClass, "w-auto! min-w-9 px-1.75"))}>
    <MessageCircle size={17} aria-hidden="true" className={on ? "fill-current" : undefined} />
    <span aria-hidden={!on} className={cn("overflow-hidden text-base font-medium whitespace-nowrap transition-[max-width,margin,opacity] duration-base ease-standard", on ? "ms-1.25 max-w-40 opacity-100" : "max-w-0 opacity-0")}>
      {t("stage.commenting")}
    </span>
  </button>
  {hint && <span role="status" className="pointer-events-none absolute end-0 top-full mt-1.5 w-max max-w-60 animate-fade-in rounded-md border-[0.5px] border-line bg-menu px-1.5 py-1 text-sm text-ink shadow-base">{t("stage.commentHint")}</span>}
  </span>;
}

function SaveButton({ name, save }: { name: string; save: ReturnType<typeof useLocalFileSave> }) {
  const icon = save.state === "saving" ? <LoaderCircle size={17} className="animate-spin" />
    : save.state === "saved" ? <Check size={17} className="text-success" />
    : save.retryable ? <RotateCcw size={17} className="text-danger" /> : <Download size={17} />;
  return <RoundButton label={save.retryable ? t("attach.retrySaveAria", { name }) : t("attach.saveAria", { name })} disabled={save.state === "saving"} onClick={() => void save.save()} icon={icon} />;
}

export function StageHeader({ titleId, name, save, underTrafficLights, scrolled, controls, onFind, onClose }: {
  titleId: string; name: string; save: ReturnType<typeof useLocalFileSave>; underTrafficLights: boolean;
  /** The file runs under the header, whose name lifts off it. */
  scrolled: boolean;
  controls: ReactNode;
  /** Shown on touch, where there is no key to open Find with. */
  onFind: (() => void) | null;
  onClose: () => void;
}) {
  const { dragProps, noDragStyle } = useCaptionChrome();
  return <header role="toolbar" aria-label={t("stage.tools")} data-stage-chrome {...dragProps}
    className={cn("absolute inset-x-0 top-0 z-[2] flex h-15 items-center gap-2 px-3", underTrafficLights && "ps-22")}>
    <span aria-hidden="true" className="min-w-0 flex-1 basis-0 max-md:hidden" />
    <h2 id={titleId} title={name} className={cn("flex h-10 max-w-105 min-w-0 items-center rounded-full bg-composer px-3.5 text-lg font-medium text-ink ring-[0.5px] ring-line transition-shadow duration-fast max-md:max-w-none max-md:flex-initial", scrolled && "shadow-popup")}>
      <span className="truncate">{name}</span>
    </h2>
    <div style={noDragStyle} className="flex min-w-max flex-1 basis-0 items-center justify-end gap-2">
      {controls}
      {onFind && <RoundButton label={t("stage.find")} icon={<Search size={17} />} onClick={onFind} className="hidden touch:flex" />}
      <SaveButton name={name} save={save} />
      <RoundButton data-stage-close label={t("stage.close")} aria-keyshortcuts="Escape" icon={<X size={18} />} onClick={onClose} />
    </div>
  </header>;
}

/** Find in the open file, over its top corner while it is in use. */
export function StageFind({ query, match, matches, onQuery, onStep, onClose }: {
  query: string; match: number; matches: number; onQuery: (query: string) => void; onStep: (direction: 1 | -1) => void; onClose: () => void;
}) {
  const none = query.trim() !== "" && !matches;
  return <div role="search" data-stage-chrome className="absolute end-4 top-15 z-[2] flex h-8.5 animate-menu-in items-center gap-0.5 rounded-lg bg-composer px-1.5 shadow-popup ring-[0.5px] ring-line">
    <Search size={14} aria-hidden="true" className="mx-1 shrink-0 text-ink-tertiary" />
    <input autoFocus data-stage-find value={query} onFocus={(event) => event.target.select()} onChange={(event) => onQuery(event.target.value)} aria-label={t("stage.find")} placeholder={t("stage.find")}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); onStep(event.shiftKey ? -1 : 1); }
        if (event.key === "Escape") { event.preventDefault(); onClose(); }
      }}
      className="w-37 min-w-0 bg-transparent text-sm text-ink outline-none placeholder:text-ink-tertiary" />
    <span role="status" className={cn("min-w-10 shrink-0 px-1 text-end text-xs tabular-nums whitespace-nowrap", none ? "text-danger" : "text-ink-tertiary")}>
      {none ? t("stage.findNone") : query.trim() ? `${(match + 1).toLocaleString()}/${matches.toLocaleString()}` : ""}
    </span>
    <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-line" />
    <button type="button" className="table-action" aria-label={t("stage.findPrevious")} title={t("stage.findPrevious")} disabled={!matches} onClick={() => onStep(-1)}><ChevronUp size={14} /></button>
    <button type="button" className="table-action" aria-label={t("stage.findNext")} title={t("stage.findNext")} disabled={!matches} onClick={() => onStep(1)}><ChevronDown size={14} /></button>
    <button type="button" className="table-action" aria-label={t("stage.findClose")} title={t("stage.findClose")} onClick={onClose}><X size={14} /></button>
  </div>;
}
