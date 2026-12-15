import { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronUp, MessageSquareQuote, MoveHorizontal, Search, X, ZoomIn, ZoomOut } from "lucide-react";

import { useLocalFileSave } from "../AttachmentPreview";
import { focusComposer } from "../CitationUI";
import { useCaptionChrome, useDesktopCapabilities, windowFramed } from "../DesktopCapabilities";
import { DocumentFileContent } from "../document-preview/DocumentFilePreview";
import { HtmlFileContent, SaveIconButton } from "../HtmlFilePreview";
import { MarkdownFileContent } from "../MarkdownFilePreview";
import type { MarkupTarget } from "../ImageMarkup";
import { ImageFileContent, TextFileContent } from "../PlainFilePreview";
import { TableFileContent } from "../TableFilePreview";
import { Input } from "../ui/Input";
import { StageContext, type StageControls, type StagePages, type StageSelection } from "./stage-context";
import { citationShortcutHint, citationTabShortcut, isCitationShortcut } from "@/lib/citations-dom";
import { cn } from "@/lib/cn";
import { appendDraftAttachments } from "@/lib/drafts";
import { fileCitation, fileQuote } from "@/lib/file-quote";
import { closeFileStage, dropFileStage, STAGE_BESIDE_CHAT, stageKeyAction, stageKind, pinchZoom, useOpenStage, zoomStep, ZOOM_STEPS, type StagedFile, type StageZoom } from "@/lib/file-stage";
import { stepMatch } from "@/lib/find-in-text";
import { t } from "@/lib/i18n";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";
import { tableDelimiter } from "@/lib/table-data";
import { SidePanelHandle, useSidePanelResize } from "../SidePanelResize";

/** The conversation docked beside the stage, whose composer takes a comment. */
export interface StageConversation { ownerType: "bot" | "group"; ownerId: string; draftId: string }

const COMMENT_BUTTON = { width: 132, height: 32, gap: 8 };

function commentButtonPlace(anchor: StageSelection["anchor"]): { left: number; top: number } {
  const below = anchor.bottom + COMMENT_BUTTON.gap;
  const fitsBelow = below + COMMENT_BUTTON.height <= window.innerHeight - COMMENT_BUTTON.gap;
  return {
    left: Math.max(COMMENT_BUTTON.gap, Math.min(anchor.left, window.innerWidth - COMMENT_BUTTON.width - COMMENT_BUTTON.gap)),
    top: Math.max(COMMENT_BUTTON.gap, fitsBelow ? below : anchor.top - COMMENT_BUTTON.height - COMMENT_BUTTON.gap),
  };
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-hairline/60 @max-4xl:hidden" />;
}

function PageControls({ pages }: { pages: StagePages }) {
  const [input, setInput] = useState(String(pages.current));
  useEffect(() => setInput(String(pages.current)), [pages.current]);
  return <div className="flex items-center gap-0.5 text-sm text-ink-secondary">
    <button type="button" className="table-action" aria-label={t("document.previousPage")} title={t("document.previousPage")} disabled={pages.current <= 1} onClick={() => pages.goTo(pages.current - 1)}><ChevronUp size={14} /></button>
    <button type="button" className="table-action" aria-label={t("document.nextPage")} title={t("document.nextPage")} disabled={pages.current >= pages.total} onClick={() => pages.goTo(pages.current + 1)}><ChevronDown size={14} /></button>
    <form className="flex items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); const page = Number(input); if (Number.isFinite(page)) pages.goTo(page); }}>
      <Input size="sm" value={input} inputMode="numeric" aria-label={t("document.goToPage")} onChange={(event) => setInput(event.target.value)}
        onBlur={() => setInput(String(pages.current))} className="w-12 px-1.5 text-center tabular-nums" />
      <span className="tabular-nums whitespace-nowrap">{t("document.pageCount", { count: pages.total.toLocaleString() })}</span>
    </form>
  </div>;
}

function ZoomControls({ percent, zoom, onZoom }: { percent: number; zoom: StageZoom; onZoom: (zoom: StageZoom) => void }) {
  const factor = percent / 100;
  return <div className="flex items-center gap-0.5">
    <button type="button" className="table-action" aria-label={t("document.zoomOut")} title={t("document.zoomOut")} aria-keyshortcuts="-" disabled={factor <= ZOOM_STEPS[0]! + 0.001} onClick={() => onZoom(zoomStep(factor, -1))}><ZoomOut size={14} /></button>
    <span className="min-w-11 text-center text-sm tabular-nums text-ink-secondary max-sm:hidden" aria-live="polite">{percent}%</span>
    <button type="button" className="table-action" aria-label={t("document.zoomIn")} title={t("document.zoomIn")} aria-keyshortcuts="+" disabled={factor >= ZOOM_STEPS.at(-1)! - 0.001} onClick={() => onZoom(zoomStep(factor, 1))}><ZoomIn size={14} /></button>
    <button type="button" className="table-action" aria-label={t("document.fitWidth")} title={t("document.fitWidth")} aria-keyshortcuts="0" aria-pressed={zoom === "fit"} onClick={() => onZoom("fit")}><MoveHorizontal size={14} /></button>
  </div>;
}

function FindControls({ input, query, match, matches, onQuery, onStep }: {
  input: RefObject<HTMLInputElement | null>; query: string; match: number; matches: number; onQuery: (query: string) => void; onStep: (direction: 1 | -1) => void;
}) {
  const searching = query.trim() !== "";
  return <div role="search" className="flex items-center gap-0.5">
    <label className="flex h-7.5 items-center gap-1.5 rounded-md bg-fill px-2 text-ink-secondary focus-within:ring-1 focus-within:ring-accent">
      <Search size={13} aria-hidden="true" className="shrink-0" />
      <input ref={input} value={query} onChange={(event) => onQuery(event.target.value)} aria-label={t("stage.find")} placeholder={t("stage.find")}
        aria-keyshortcuts={isMacPlatform() ? "Meta+F" : "Control+F"}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onStep(event.shiftKey ? -1 : 1); } }}
        className="w-28 min-w-0 bg-transparent max-sm:w-20 text-sm text-ink outline-none placeholder:text-ink-tertiary" />
      {searching && <span role="status" className="shrink-0 text-xs tabular-nums whitespace-nowrap">
        {matches ? t("stage.findCount", { current: (match + 1).toLocaleString(), total: matches.toLocaleString() }) : t("stage.findNone")}
      </span>}
    </label>
    <button type="button" className="table-action" aria-label={t("stage.findPrevious")} title={t("stage.findPrevious")} disabled={!matches} onClick={() => onStep(-1)}><ChevronUp size={14} /></button>
    <button type="button" className="table-action" aria-label={t("stage.findNext")} title={t("stage.findNext")} disabled={!matches} onClick={() => onStep(1)}><ChevronDown size={14} /></button>
  </div>;
}

function StageContent({ file, markup }: { file: StagedFile; markup: MarkupTarget | null }) {
  const kind = stageKind(file);
  if (kind === "html") return <HtmlFileContent path={file.path} name={file.name} message={file.message} />;
  if (kind === "markdown") return <MarkdownFileContent path={file.path} name={file.name} message={file.message} />;
  if (kind === "image") return <ImageFileContent path={file.path} name={file.name} message={file.message} markup={markup} />;
  if (kind === "text") return <TextFileContent path={file.path} name={file.name} message={file.message} />;
  if (kind === "table") return <TableFileContent path={file.path} name={file.name} message={file.message} delimiter={tableDelimiter(file.name) ?? tableDelimiter(file.path) ?? ","} />;
  return kind && <DocumentFileContent path={file.path} name={file.name} message={file.message} kind={kind} />;
}

/** A file open for reading with its tools above it. Beside a conversation it is a region of the window, and a
 * selection in it can be sent to that conversation's composer; with none it covers the window as a modal. */
export function FileStage({ file, opener, conversation }: { file: StagedFile; opener: HTMLElement | null; conversation: StageConversation | null }) {
  const save = useLocalFileSave(file.path, file.name, file.message);
  const [zoom, setZoom] = useState<StageZoom>("fit");
  const [percent, showZoom] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const shownQuery = useDeferredValue(query);
  const [match, setMatch] = useState(0);
  const [matches, showMatches] = useState<number | null>(null);
  const [pages, showPages] = useState<StagePages | null>(null);
  const [offer, offerComment] = useState<StageSelection | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const region = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const commentButton = useRef<HTMLButtonElement>(null);
  const tabShortcut = useRef(citationTabShortcut()).current;
  const returnsFocus = useRef(true);
  const isMac = useRef(isMacPlatform()).current;
  const titleId = useId();
  const { capabilities } = useDesktopCapabilities();
  const { dragProps } = useCaptionChrome();
  const resize = useSidePanelResize("file");
  const underTrafficLights = capabilities.windowChrome === "mac-inset" && !windowFramed(capabilities);
  const shownMatch = matches ? Math.min(match, matches - 1) : 0;

  useEffect(() => {
    if (!conversation) dialog.current?.showModal();
    (conversation ? region.current : dialog.current)?.focus({ preventScroll: true });
    return () => { if (returnsFocus.current && opener?.isConnected) opener.focus(); };
  }, [opener, conversation === null]);

  useEffect(() => { if (!offer) tabShortcut.reset(); }, [offer, tabShortcut]);

  const search = (value: string) => { setQuery(value); setMatch(0); };
  const comment = () => {
    if (!offer || !conversation) return;
    const quote = fileQuote({ name: file.name, place: offer.place, text: offer.text });
    if (!quote) return;
    appendDraftAttachments(conversation.draftId, [fileCitation({ ownerType: conversation.ownerType, ownerId: conversation.ownerId, ...file.message }, quote)]);
    offer.clear();
    offerComment(null);
    backToComposer();
  };
  const backToComposer = () => {
    if (!window.matchMedia(STAGE_BESIDE_CHAT).matches) {
      returnsFocus.current = false;
      closeFileStage();
    }
    focusComposer();
  };
  const markup = conversation && { conversation, done: () => backToComposer() };

  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    const field = (event.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]") ?? null;
    if (offer && conversation) {
      if (isCitationShortcut(event, isMac)) { event.preventDefault(); comment(); return; }
      if (!field && tabShortcut.handle(event, commentButton.current)) return;
    }
    const action = stageKeyAction(event);
    if (!action || (field && action !== "find" && action !== "close")) return;
    event.preventDefault();
    if (action === "close") {
      if (field === findInput.current && query) search("");
      else closeFileStage();
    } else if (action === "find") {
      if (matches !== null) { findInput.current?.focus(); findInput.current?.select(); }
    } else if (action === "fit") {
      setZoom("fit");
    } else if (percent !== null) {
      setZoom(zoomStep(percent / 100, action === "zoomIn" ? 1 : -1));
    }
  };
  const latestKey = useRef(onKey);
  latestKey.current = onKey;
  const onFrameKey = useCallback((event: KeyboardEvent) => latestKey.current(event), []);
  const pinchFactor = useRef<number | null>(null);
  pinchFactor.current = percent === null ? null : percent / 100;
  const onFrameWheel = useCallback((event: WheelEvent) => {
    if (!event.ctrlKey || pinchFactor.current === null) return;
    event.preventDefault();
    pinchFactor.current = pinchZoom(pinchFactor.current, event.deltaY);
    setZoom(pinchFactor.current);
  }, []);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = content.current;
    element?.addEventListener("wheel", onFrameWheel, { passive: false });
    return () => element?.removeEventListener("wheel", onFrameWheel);
  }, [onFrameWheel]);
  const docked = conversation !== null;
  useEffect(() => {
    if (!docked) return;
    const onUnfocusedKey = (event: KeyboardEvent) => { if (event.target === document.body) latestKey.current(event); };
    document.addEventListener("keydown", onUnfocusedKey);
    return () => document.removeEventListener("keydown", onUnfocusedKey);
  }, [docked]);

  const controls = useMemo<StageControls>(() => ({
    zoom, query: shownQuery, match: shownMatch, save, actions, showZoom, showMatches, showPages, offerComment, onFrameKey, onFrameWheel,
  }), [zoom, shownQuery, shownMatch, save, actions, onFrameKey, onFrameWheel]);

  const [commentPlace, setCommentPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => setCommentPlace(offer ? commentButtonPlace(offer.anchor) : null), [offer]);

  const shortcut = citationShortcutHint(isMac);
  const stage: ReactNode = <>
    <header role="toolbar" aria-label={t("stage.tools")} {...dragProps}
      className={cn("@container flex min-h-12 shrink-0 flex-wrap items-center gap-x-1 gap-y-1 border-b border-hairline/40 px-2 py-1.5", underTrafficLights && (conversation ? "max-[900px]:ps-22" : "ps-22"))}>
      {conversation && <button type="button" className="table-action file-stage-back gap-1 px-2 text-sm whitespace-nowrap" onClick={closeFileStage}>
        <ChevronLeft size={16} aria-hidden="true" />{t("stage.backToChat")}
      </button>}
      <h2 id={titleId} title={file.name} className="min-w-16 flex-1 truncate px-1.5 text-base font-medium text-ink">{file.name}</h2>
      {pages && <><PageControls pages={pages} /><Divider /></>}
      {percent !== null && <><ZoomControls percent={percent} zoom={zoom} onZoom={setZoom} /><Divider /></>}
      {matches !== null && <><FindControls input={findInput} query={query} match={shownMatch} matches={matches} onQuery={search}
        onStep={(direction) => setMatch(stepMatch(shownMatch, matches, direction))} /><Divider /></>}
      <div ref={setActions} className="contents" />
      <SaveIconButton name={file.name} save={save} retryable={save.retryable} />
      <button type="button" className={cn("table-action", conversation && "file-stage-close")} aria-label={t("stage.close")} title={t("stage.close")} aria-keyshortcuts="Escape" onClick={closeFileStage}><X size={16} /></button>
    </header>
    {save.state === "failed" && <p role="alert" className="shrink-0 border-b border-hairline/40 px-4 py-1.5 text-end text-sm text-danger">{save.reason}</p>}
    <div ref={content} className="flex min-h-0 flex-1 flex-col bg-inset">
      <StageContext.Provider value={controls}><StageContent file={file} markup={markup} /></StageContext.Provider>
    </div>
    {offer && conversation && commentPlace && createPortal(
      <div className="fixed z-50 rounded-full bg-composer shadow-popup ring-[0.5px] ring-composer-ring" style={commentPlace}>
        <button ref={commentButton} type="button" aria-label={t("stage.commentAria")} title={`${t("stage.commentAria")} (${shortcut})`}
          aria-keyshortcuts={isMac ? "Meta+L" : "Control+L"}
          onPointerDown={(event) => event.preventDefault()} onClick={comment}
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); offer.clear(); offerComment(null); } }}
          className="flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium whitespace-nowrap text-ink hover:bg-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
          <MessageSquareQuote size={14} aria-hidden="true" />{t("stage.comment")}
        </button>
      </div>, document.body,
    )}
  </>;
  const onKeyDown = (event: ReactKeyboardEvent) => onKey(event.nativeEvent);

  if (!conversation) {
    return createPortal(
      <dialog ref={dialog} tabIndex={-1} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); closeFileStage(); }} onClose={dropFileStage} onKeyDown={onKeyDown}
        className="m-0 flex size-full max-h-none max-w-none flex-col overflow-hidden bg-panel p-0 text-ink focus-visible:outline-none">
        {stage}
      </dialog>, document.body,
    );
  }
  return <section ref={region} tabIndex={-1} aria-labelledby={titleId} data-file-stage-region onKeyDown={onKeyDown} {...resize.panel}
    className="file-stage flex h-full min-w-0 flex-col bg-panel text-ink focus-visible:outline-none">
    {stage}
    <SidePanelHandle handle={resize.handle} />
  </section>;
}

/** The open file over the whole window, for a page with no conversation to put it beside. */
export function FileStageOverlay() {
  const staged = useOpenStage();
  return staged && <FileStage key={`${staged.message.threadId}:${staged.message.messageId}:${staged.path}`} file={staged} opener={staged.opener} conversation={null} />;
}
