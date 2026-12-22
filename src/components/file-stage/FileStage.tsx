import { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { MessageSquareQuote } from "lucide-react";

import { useLocalFileSave } from "../AttachmentPreview";
import { focusComposer } from "../CitationUI";
import { useCommentRecipient } from "../CommentBox";
import { useDesktopCapabilities, windowFramed } from "../DesktopCapabilities";
import { CommentLayer, LandingRings, type CommentKeys } from "./CommentLayer";
import type { Surface } from "./comment-target";
import type { StageConversation } from "./conversation";
import { Filmstrip, FILMSTRIP_ROOM } from "./Filmstrip";
import { StageContent } from "./StageContent";
import { CommentToggle, StageFind, StageHeader, StagePageCounter, StageZoom } from "./StageHeader";
import { StageContext, type StageControls, type StageKeyListener, type StageLanding, type StagePages, type StageTarget } from "./stage-context";
import { StageStatusRow, STATUS_ROOM, useStageStatus } from "./StageStatus";
import { useComposerOver } from "./use-composer-over";
import { citationShortcutHint, citationTabShortcut, isCitationShortcut } from "@/lib/citations-dom";
import { withCitationComment } from "@/lib/citations";
import { appendDraftAttachments } from "@/lib/drafts";
import { fileCitation, fileQuote } from "@/lib/file-quote";
import { closeFileStage, dropFileStage, moveStagePicture, stageKeyAction, stageKind, pinchZoom, useOpenStage, zoomStep, type StagedFile, type StagedPicture, type StageJump } from "@/lib/file-stage";
import { stepMatch } from "@/lib/find-in-text";
import { t } from "@/lib/i18n";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";
import { reducedMotion } from "@/lib/reduced-motion";

const QUOTE_BUTTON = { width: 132, height: 32, gap: 8 };

function quoteButtonPlace(target: StageTarget): { left: number; top: number } {
  const last = target.rects().at(-1) ?? new DOMRect();
  const below = last.bottom + QUOTE_BUTTON.gap;
  const fitsBelow = below + QUOTE_BUTTON.height <= window.innerHeight - QUOTE_BUTTON.gap;
  return {
    left: Math.max(QUOTE_BUTTON.gap, Math.min(last.left, window.innerWidth - QUOTE_BUTTON.width - QUOTE_BUTTON.gap)),
    top: Math.max(QUOTE_BUTTON.gap, fitsBelow ? below : last.top - QUOTE_BUTTON.height - QUOTE_BUTTON.gap),
  };
}

/** The frames a viewer draws in, whose documents never pass their events to the window around them. */
function useFrames(onKey: (event: KeyboardEvent) => void, onWheel: (event: WheelEvent) => void, onScrolled: (scrolled: boolean) => void) {
  const [frames, setFrames] = useState<readonly Surface[]>([]);
  const latest = useRef({ onKey, onWheel });
  latest.current = { onKey, onWheel };
  const joinFrame = useCallback((frame: HTMLIFrameElement) => {
    const page = frame.contentDocument;
    if (!page) return () => {};
    const surface: Surface = { root: page.body, origin: () => { const { left, top } = frame.getBoundingClientRect(); return { left, top }; } };
    const listening = new AbortController();
    const { signal } = listening;
    page.addEventListener("keydown", (event) => latest.current.onKey(event), { signal });
    page.addEventListener("wheel", (event) => latest.current.onWheel(event), { passive: false, signal });
    page.addEventListener("scroll", () => onScrolled((page.scrollingElement?.scrollTop ?? 0) > 0), { passive: true, signal });
    setFrames((current) => [...current, surface]);
    return () => {
      listening.abort();
      setFrames((current) => current.filter((each) => each !== surface));
    };
  }, [onScrolled]);
  return { frames, joinFrame };
}

const NO_PICTURES: readonly StagedPicture[] = [];
const MEDIA = new Set(["image", "video", "audio"]);
/** Keys that belong to a control rather than to the picture beside it. */
const ARROW_CONTROLS = "[role=tab], [role=radio], [role=slider]";

/** Whether the file has moved under the header. */
function useScrolled(content: HTMLElement | null, path: string) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    setScrolled(false);
    const follow = ({ target }: Event) => {
      if (target instanceof HTMLElement && target.scrollHeight > target.clientHeight && !target.closest("[data-stage-chrome]")) setScrolled(target.scrollTop > 0);
    };
    content?.addEventListener("scroll", follow, { capture: true, passive: true });
    return () => content?.removeEventListener("scroll", follow, { capture: true });
  }, [content, path]);
  return { scrolled, setScrolled };
}

/** An open file with its tools floating above it. Over a conversation it leaves that conversation's composer on top, where
 * its comments go; with none it covers the window as a modal. */
export function FileStage({ file, pictures = NO_PICTURES, jump = null, opener, conversation, closing = false }: {
  file: StagedFile; pictures?: readonly StagedPicture[]; jump?: StageJump | null; opener: HTMLElement | null; conversation: StageConversation | null; closing?: boolean;
}) {
  const save = useLocalFileSave(file.path, file.name, file.message);
  const [zoom, setZoom] = useState(1);
  const [zooms, showZoom] = useState(false);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState("");
  const shownQuery = useDeferredValue(query);
  const [match, setMatch] = useState(0);
  const [matches, showMatches] = useState<number | null>(null);
  const [pages, showPages] = useState<StagePages | null>(null);
  const [offer, offerComment] = useState<StageTarget | null>(null);
  const [commenting, setCommenting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [markupSlot, setMarkupSlot] = useState<HTMLElement | null>(null);
  const [held, holdPicture] = useState(false);
  const [pendingJump, setPendingJump] = useState(jump);
  const [landing, setLanding] = useState<StageLanding | null>(null);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const region = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const quoteButton = useRef<HTMLButtonElement>(null);
  const commentKeys = useRef<CommentKeys | null>(null);
  const viewerKeys = useRef<StageKeyListener | null>(null);
  const onKeys = useCallback((listener: StageKeyListener | null) => { viewerKeys.current = listener; }, []);
  const tabShortcut = useRef(citationTabShortcut()).current;
  const isMac = useRef(isMacPlatform()).current;
  const titleId = useId();
  const { capabilities } = useDesktopCapabilities();
  const recipient = useCommentRecipient(conversation);
  const status = useStageStatus(conversation);
  const composerRoom = useComposerOver(region, conversation !== null);
  const several = pictures.length > 1;
  const floor = composerRoom + (status ? STATUS_ROOM : 0);
  const bottomRoom = floor + (several ? FILMSTRIP_ROOM : 0);
  const { scrolled, setScrolled } = useScrolled(content, file.path);
  const underTrafficLights = capabilities.windowChrome === "mac-inset" && !windowFramed(capabilities);
  const shownMatch = matches ? Math.min(match, matches - 1) : 0;
  const docked = conversation !== null;

  useEffect(() => {
    if (!docked) dialog.current?.showModal();
    const writing = docked && document.activeElement?.closest("[data-composer-dock]");
    if (!writing) (docked ? region.current : dialog.current)?.querySelector<HTMLElement>("[data-stage-close]")?.focus({ preventScroll: true });
    return () => { if (opener?.isConnected) opener.focus(); };
  }, [opener, docked]);

  useEffect(() => { if (!offer) tabShortcut.reset(); }, [offer, tabShortcut]);
  useEffect(() => {
    setPendingJump(jump);
    setLanding(null);
    if (jump) setCommenting(false);
  }, [jump]);
  const land = useCallback((next: StageLanding) => { setPendingJump(null); setLanding(next); }, []);
  const landed = useCallback(() => setLanding(null), []);
  const takeFocus = useCallback(() => content?.focus({ preventScroll: true }), [content]);

  const search = (value: string) => { setQuery(value); setMatch(0); };
  const closeFind = () => {
    setFinding(false);
    search("");
    (region.current ?? dialog.current)?.focus({ preventScroll: true });
  };
  const addToMessage = (target: StageTarget, comment?: string) => {
    if (!conversation) return;
    const citation = fileCitation({ ownerType: conversation.ownerType, ownerId: conversation.ownerId, ...file.message }, fileQuote({ name: file.name, place: target.place, text: target.text }),
      { path: file.path, name: file.name, place: target.place, spot: target.spot ?? {} });
    appendDraftAttachments(conversation.draftId, [comment ? withCitationComment(citation, comment) : citation]);
  };
  const quote = () => {
    if (!offer) return;
    addToMessage(offer);
    offer.clear();
    offerComment(null);
    focusComposer();
  };
  const toggleCommenting = () => {
    if (!docked) return;
    setCommenting((on) => !on);
    takeFocus();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    const field = (event.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]") ?? null;
    if (commenting && !field && commentKeys.current?.onKey(event)) { event.preventDefault(); return; }
    if (offer && docked && !commenting) {
      if (isCitationShortcut(event, isMac)) { event.preventDefault(); quote(); return; }
      if (!field && tabShortcut.handle(event, quoteButton.current)) return;
    }
    if (!field && !commenting && viewerKeys.current?.(event)) { event.preventDefault(); return; }
    if (several && !held && !field && !commenting && !event.metaKey && !event.ctrlKey && !event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")
      && !(event.target as Element | null)?.closest?.(ARROW_CONTROLS)) {
      event.preventDefault();
      moveStagePicture(event.key === "ArrowRight" ? 1 : -1);
      return;
    }
    const action = stageKeyAction(event);
    if (!action || (field && action !== "find" && action !== "close" && action !== "comment")) return;
    if ((action === "find" && matches === null) || (action === "comment" && !docked)) return;
    event.preventDefault();
    if (action === "close") {
      if (commenting) setCommenting(false);
      else if (finding) closeFind();
      else closeFileStage();
    } else if (action === "comment") toggleCommenting();
    else if (action === "find") {
      setFinding(true);
      region.current?.querySelector<HTMLInputElement>("[data-stage-find]")?.select();
    } else if (zooms) setZoom(action === "fit" ? 1 : zoomStep(zoom, action === "zoomIn" ? 1 : -1));
  };
  const pinching = useRef(zoom);
  pinching.current = zoom;
  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey || !zooms) return;
    event.preventDefault();
    pinching.current = pinchZoom(pinching.current, event.deltaY);
    setZoom(pinching.current);
  };
  const latest = useRef({ onKey, onWheel });
  latest.current = { onKey, onWheel };
  const { frames, joinFrame } = useFrames(onKey, onWheel, setScrolled);
  const surfaces = useMemo<readonly Surface[]>(() => content ? [{ root: content }, ...frames] : frames, [content, frames]);
  useEffect(() => {
    const follow = (event: WheelEvent) => latest.current.onWheel(event);
    content?.addEventListener("wheel", follow, { passive: false });
    return () => content?.removeEventListener("wheel", follow);
  }, [content]);
  useEffect(() => {
    if (!docked) return;
    // The composer over the file is outside its region: Escape there closes the file once the composer has no use for it.
    const outside = (event: KeyboardEvent) => {
      const target = event.target as Element | null;
      const unfocused = target === document.body;
      const inComposer = event.key === "Escape" && target?.closest?.("[data-composer-dock]");
      if (unfocused || inComposer) latest.current.onKey(event);
    };
    document.addEventListener("keydown", outside);
    return () => document.removeEventListener("keydown", outside);
  }, [docked]);

  const controls = useMemo<StageControls>(() => ({
    zoom, query: shownQuery, match: shownMatch, commenting, setCommenting, save, actions, markupSlot, showZoom, showMatches, showPages, offerComment, onKeys, joinFrame, bottomRoom, close: closeFileStage,
    takeFocus, holdPicture, jump: pendingJump, land,
  }), [zoom, shownQuery, shownMatch, commenting, save, actions, markupSlot, onKeys, joinFrame, bottomRoom, takeFocus, pendingJump, land]);

  const [quotePlace, setQuotePlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => setQuotePlace(offer && !commenting ? quoteButtonPlace(offer) : null);
    place();
    if (!offer || commenting) return;
    document.addEventListener("scroll", place, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", place, { capture: true });
  }, [offer, commenting]);

  const shortcut = citationShortcutHint(isMac);
  const stage = <>
    <StageHeader titleId={titleId} name={file.name} save={save} underTrafficLights={underTrafficLights} scrolled={scrolled} onClose={closeFileStage}
      onFind={matches === null ? null : () => setFinding(true)}
      controls={<>
        {pages && pages.total > 1 && <StagePageCounter pages={pages} />}
        {zooms && <StageZoom zoom={zoom} onZoom={setZoom} />}
        <div ref={setActions} className="contents" />
        {docked && <CommentToggle on={commenting} hint={commenting && !picking} recipient={recipient} onToggle={toggleCommenting} />}
        <div ref={setMarkupSlot} className="contents" />
      </>} />
    {finding && matches !== null && <StageFind query={query} match={shownMatch} matches={matches} onQuery={search} onClose={closeFind}
      onStep={(direction) => setMatch(stepMatch(shownMatch, matches, direction))} />}
    {save.state === "failed" && <p role="alert" className="absolute inset-x-0 top-15 z-[2] px-4 text-end text-sm text-danger">{save.reason}</p>}
    <div ref={setContent} tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
      <StageContext.Provider value={controls}><StageContent file={file} markup={conversation && { conversation, done: focusComposer }} /></StageContext.Provider>
    </div>
    {commenting && <CommentLayer key={file.path} surfaces={surfaces} offer={offer} recipient={recipient} bottomRoom={bottomRoom} keys={commentKeys} onPicking={setPicking} onComment={addToMessage} />}
    {landing && !commenting && <LandingRings surfaces={surfaces} landing={landing} fill={recipient?.fill} onDone={landed} />}
    {several && !held && <Filmstrip pictures={pictures} path={file.path} bottom={floor} />}
    {status && <StageStatusRow status={status} face={recipient?.face} bottom={composerRoom} />}
    {offer && docked && quotePlace && createPortal(
      <div className="fixed z-50 rounded-full bg-composer shadow-popup ring-[0.5px] ring-composer-ring" style={quotePlace}>
        <button ref={quoteButton} type="button" aria-label={t("stage.commentAria")} title={`${t("stage.commentAria")} (${shortcut})`}
          aria-keyshortcuts={isMac ? "Meta+L" : "Control+L"}
          onPointerDown={(event) => event.preventDefault()} onClick={quote}
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); offer.clear(); offerComment(null); } }}
          className="flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium whitespace-nowrap text-ink hover:bg-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
          <MessageSquareQuote size={14} aria-hidden="true" />{t("stage.quote")}
        </button>
      </div>, document.body,
    )}
  </>;
  const shared = {
    tabIndex: -1, "aria-labelledby": titleId, "data-state": closing ? "closing" : "open",
    onKeyDown: (event: ReactKeyboardEvent) => onKey(event.nativeEvent),
    "data-media": MEDIA.has(stageKind(file) ?? "") ? "" : undefined,
    style: { "--stage-bottom": `${bottomRoom}px`, "--stage-floor": `${floor}px` } as CSSProperties,
  };

  if (!docked) {
    return createPortal(
      <dialog ref={dialog} {...shared} onCancel={(event) => { event.preventDefault(); closeFileStage(); }} onClose={dropFileStage}
        className="file-stage m-0 size-full max-h-none max-w-none p-0">
        {stage}
      </dialog>, document.body,
    );
  }
  return <section ref={region} role="dialog" {...shared} inert={closing} data-file-stage-region className="file-stage absolute inset-0 z-40">
    {stage}
  </section>;
}

const CLOSE_MS = 160;
/** One stage for all of a message's pictures, so moving between them does not open and close it. */
const stageKey = (file: StagedFile & { pictures: readonly StagedPicture[] }) => `${file.message.threadId}:${file.message.messageId}:${file.pictures.length > 1 ? "" : file.path}`;

/** The open file over its conversation, kept a moment longer while it fades out. */
export function FileStageSlot({ conversation }: { conversation: StageConversation | null }) {
  const staged = useOpenStage();
  const [shown, setShown] = useState(staged);
  if (staged && staged !== shown) setShown(staged);
  useEffect(() => {
    if (staged || !shown) return;
    const timer = setTimeout(() => setShown(null), reducedMotion() ? 0 : CLOSE_MS);
    return () => clearTimeout(timer);
  }, [staged, shown]);
  const drawn = staged ?? shown;
  return drawn && <FileStage key={stageKey(drawn)} file={drawn} pictures={drawn.pictures} jump={drawn.jump} opener={drawn.opener} conversation={drawn.overDialog ? null : conversation} closing={!staged} />;
}
