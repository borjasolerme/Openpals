import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Brush, Check, PencilLine, Trash2, Undo2 } from "lucide-react";

import type { StageConversation } from "./file-stage/FileStage";
import { Button } from "./ui/Button";
import { cn } from "@/lib/cn";
import { uploadDraftImage } from "@/lib/draft-images";
import { appendComposerDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import {
  addMark, badgePlace, BADGE_SIZE, boxBetween, commentMarks, extendTrail, isCommentMark, LINE_WIDTH, linePath, MARK_NOTE_MAX,
  markColor, markedUpName, markedUpPicture, markForGesture, markupRequest, movedEnough, setMarkNote,
  type CommentMark, type Gesture, type Mark, type MarkupPoint, type PictureSize,
} from "@/lib/image-markup";

/** Where a marked-up picture goes: the composer of the conversation beside the stage, then `done`. */
export interface MarkupTarget { conversation: StageConversation; done: () => void }

interface Press extends Gesture { pointerId: number; origin: { x: number; y: number } }
interface OpenNote { id: string; original: string }

let nextMark = 0;

/** The shown picture's box inside the scrolling frame, which the marks layer covers exactly. */
function usePictureBox(picture: RefObject<HTMLImageElement | null>): { left: number; top: number; width: number; height: number } | null {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const image = picture.current;
    if (!image) return;
    const measure = () => setBox(image.offsetWidth ? { left: image.offsetLeft, top: image.offsetTop, width: image.offsetWidth, height: image.offsetHeight } : null);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(image);
    if (image.parentElement) observer.observe(image.parentElement);
    return () => observer.disconnect();
  }, [picture]);
  return box;
}

function NoteEditor({ mark, number, size, onChange, onDone, onCancel, onRemove }: {
  mark: CommentMark; number: number; size: PictureSize;
  onChange: (note: string) => void; onDone: () => void; onCancel: () => void; onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), [mark.id]);
  const place = badgePlace(mark, { width: BADGE_SIZE / size.width, height: BADGE_SIZE / size.height });
  const below = place.y * size.height + BADGE_SIZE + 6;
  const fitsBelow = below + 44 <= size.height;
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); onDone(); }
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCancel(); }
  };
  return <div role="dialog" aria-label={t("markup.noteAria", { number })} data-markup-note
    onPointerDown={(event) => event.stopPropagation()}
    style={{ left: Math.max(0, Math.min(place.x * size.width, size.width - 260)), ...(fitsBelow ? { top: below } : { bottom: size.height - place.y * size.height + 6 }) }}
    className="absolute z-10 flex w-65 max-w-[calc(100%-8px)] items-center gap-1 rounded-full bg-composer py-1 ps-3 pe-1 shadow-popup ring-[0.5px] ring-composer-ring">
    <input ref={input} value={mark.note} maxLength={MARK_NOTE_MAX} placeholder={t("markup.notePlaceholder")} aria-label={t("markup.noteAria", { number })}
      onChange={(event) => onChange(event.target.value)} onKeyDown={onKeyDown}
      className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-tertiary" />
    <button type="button" className="table-action size-7" aria-label={t("markup.remove")} title={t("markup.remove")} onClick={onRemove}><Trash2 size={14} /></button>
    <button type="button" className="table-action size-7" aria-label={t("markup.noteDone")} title={t("markup.noteDone")} onClick={onDone}><Check size={14} /></button>
  </div>;
}

function MarksLayer({ marks, press, size, openNote, onOpen }: {
  marks: readonly Mark[]; press: Press | null; size: PictureSize; openNote: string | null; onOpen: (id: string) => void;
}) {
  const box = press?.dragged && !press.drawing ? boxBetween(press.start, press.end) : null;
  return <>
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="none">
      {marks.map((mark) => mark.kind === "line"
        ? <path key={mark.id} d={linePath(mark.points, size)} fill="none" stroke={markColor(mark.color, 0.92)} strokeWidth={LINE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
        : mark.kind === "box"
          ? <rect key={mark.id} x={mark.box.x * size.width} y={mark.box.y * size.height} width={mark.box.width * size.width} height={mark.box.height * size.height} rx={2}
            fill={markColor(mark.color, 0.1)} stroke={markColor(mark.color)} strokeWidth={2} strokeDasharray={mark.id === openNote ? undefined : "6 4"} />
          : null)}
      {press?.dragged && press.drawing && <path d={linePath(press.trail, size)} fill="none" stroke={markColor(marks.length, 0.92)} strokeWidth={LINE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />}
      {box && <rect x={box.x * size.width} y={box.y * size.height} width={box.width * size.width} height={box.height * size.height} fill="none" stroke={markColor(marks.length)} strokeWidth={2} strokeDasharray="6 4" />}
    </svg>
    {commentMarks(marks).map((mark, index) => {
      const place = badgePlace(mark, { width: BADGE_SIZE / size.width, height: BADGE_SIZE / size.height });
      const label = mark.note.trim() ? t("markup.badgeNoteAria", { number: index + 1, note: mark.note.trim() }) : t("markup.badgeAria", { number: index + 1 });
      return <button key={mark.id} type="button" data-markup-badge={index + 1} aria-label={label} title={mark.note.trim() || undefined}
        onPointerDown={(event) => event.stopPropagation()} onClick={() => onOpen(mark.id)}
        style={{ left: place.x * size.width, top: place.y * size.height, width: BADGE_SIZE, height: BADGE_SIZE, borderRadius: "11px 11px 11px 2px", backgroundColor: markColor(mark.color) }}
        className="absolute flex items-center justify-center text-xs font-semibold text-white shadow-sm ring-2 ring-white">
        {index + 1}
      </button>;
    })}
  </>;
}

/** A picture in the file stage that can be marked up: a spot or a box with a comment, or a pencil line, then sent to
 * the conversation beside it as a marked-up copy with a request to edit it. */
export function MarkablePicture({ source, picture, name, zoom, actions, target, onUnreadable }: {
  source: string; picture: Blob; name: string; zoom: number | "fit"; actions: HTMLElement | null; target: MarkupTarget | null;
  onUnreadable: () => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const shown = usePictureBox(image);
  const [armed, setArmed] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [press, setPress] = useState<Press | null>(null);
  const [note, setNote] = useState<OpenNote | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState(false);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => { setMarks([]); setNote(null); setArmed(false); }, [source]);
  useEffect(() => { if (armed && !note) layer.current?.focus({ preventScroll: true }); }, [armed, note]);

  const size: PictureSize | null = shown && { width: shown.width, height: shown.height };
  const pointAt = (event: { clientX: number; clientY: number }): MarkupPoint => {
    const rect = layer.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  const closeNote = (keep: boolean) => {
    if (!note) return;
    const mark = marks.find((each) => each.id === note.id);
    if (!keep && mark && isCommentMark(mark)) {
      setMarks(note.original ? setMarkNote(marks, note.id, note.original) : marks.filter((each) => each.id !== note.id));
    }
    setNote(null);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || sending) return;
    if (note) { closeNote(true); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = pointAt(event);
    setPress({ pointerId: event.pointerId, origin: { x: event.clientX, y: event.clientY }, start, end: start, trail: [start], dragged: false, drawing: drawing || event.shiftKey || event.altKey });
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!press || press.pointerId !== event.pointerId || !size) return;
    const end = pointAt(event);
    const dragged = press.dragged || movedEnough(press.origin, { x: event.clientX, y: event.clientY });
    setPress({ ...press, end, dragged, trail: press.drawing && dragged ? extendTrail(press.trail, end, size) : press.trail });
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!press || press.pointerId !== event.pointerId || !size) return;
    setPress(null);
    const made = markForGesture({ ...press, end: pointAt(event) }, size);
    if (!made) return;
    const id = `mark-${(nextMark += 1)}`;
    setMarks(addMark(marks, made, id));
    if (made.kind !== "line") setNote({ id, original: "" });
  };

  const onLayerKey = (event: ReactKeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (press) setPress(null);
    else setArmed(false);
  };

  const send = async () => {
    if (!target || sending) return;
    const request = markupRequest(marks);
    if (!request) return;
    setSending(true);
    setProblem(false);
    setNote(null);
    try {
      const marked = await markedUpPicture(picture, marks);
      await uploadDraftImage(target.conversation.draftId, new File([marked], markedUpName(name, marked.type), { type: marked.type }));
      appendComposerDraft(target.conversation.draftId, request);
      setMarks([]);
      setArmed(false);
      target.done();
    } catch {
      setProblem(true);
    } finally {
      setSending(false);
    }
  };

  const openMark = note && marks.find((mark) => mark.id === note.id);
  const comments = commentMarks(marks);
  const showMarks = (armed || marks.length > 0) && size && shown;

  const tools = target && actions && createPortal(<>
    <button type="button" className={cn("table-action gap-1 px-2 text-sm whitespace-nowrap", armed && "bg-fill text-ink")} aria-pressed={armed}
      title={t("markup.startHint")} onClick={() => { setArmed(!armed); setNote(null); }}>
      <PencilLine size={14} aria-hidden="true" /><span className="@max-3xl:hidden">{t("markup.start")}</span>
    </button>
    {armed && <button type="button" className={cn("table-action", drawing && "bg-fill text-ink")} aria-pressed={drawing}
      aria-label={t("markup.draw")} title={t("markup.drawHint")} onClick={() => setDrawing(!drawing)}><Brush size={14} /></button>}
    <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-hairline/60 @max-4xl:hidden" />
  </>, actions);

  return <div className="flex min-h-0 flex-1 flex-col">
    {tools}
    <div tabIndex={0} aria-label={t("document.frameTitle", { name })}
      className="relative flex min-h-0 flex-1 overflow-auto p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">
      <img ref={image} src={source} alt={name} onError={onUnreadable} draggable={false}
        style={zoom === "fit" ? undefined : { width: `${zoom * 100}%`, maxWidth: "none" }}
        className={cn(zoom === "fit" ? "m-auto max-h-full max-w-full object-contain" : "m-auto h-auto", armed && "select-none")} />
      {showMarks && <div ref={layer} role={armed ? "application" : undefined} aria-label={armed ? t("markup.layer", { name }) : undefined}
        tabIndex={armed ? 0 : undefined} data-markup-layer={armed ? "drawing" : "idle"}
        onPointerDown={armed ? onPointerDown : undefined} onPointerMove={armed ? onPointerMove : undefined} onPointerUp={armed ? onPointerUp : undefined}
        onPointerCancel={() => setPress(null)} onKeyDown={armed ? onLayerKey : undefined}
        style={{ left: shown.left, top: shown.top, width: shown.width, height: shown.height, touchAction: armed ? "none" : undefined }}
        className={cn("absolute focus-visible:outline-none", armed ? (drawing ? "cursor-crosshair" : "cursor-cell") : "pointer-events-none [&_button]:pointer-events-auto")}>
        <MarksLayer marks={marks} press={press} size={size} openNote={note?.id ?? null} onOpen={(id) => {
          const mark = marks.find((each) => each.id === id);
          if (mark && isCommentMark(mark)) { setArmed(true); setNote({ id, original: mark.note }); }
        }} />
        {openMark && isCommentMark(openMark) && <NoteEditor mark={openMark} number={comments.indexOf(openMark) + 1} size={size}
          onChange={(text) => setMarks(setMarkNote(marks, openMark.id, text))} onDone={() => closeNote(true)} onCancel={() => closeNote(false)}
          onRemove={() => { setMarks(marks.filter((mark) => mark.id !== openMark.id)); setNote(null); }} />}
      </div>}
    </div>
    {target && (armed || marks.length > 0) && <div role="toolbar" aria-label={t("markup.tools")} data-markup-bar
      className="flex shrink-0 flex-wrap items-center gap-2 border-t border-hairline/40 bg-panel px-3 py-2">
      <p className="min-w-0 flex-1 text-sm text-ink-secondary" aria-live="polite">
        {problem ? <span role="alert" className="text-danger">{t("markup.failed")}</span>
          : marks.length ? t("markup.count", { count: marks.length }) : t("markup.hint")}
      </p>
      {marks.length > 0 && <>
        <button type="button" className="table-action" aria-label={t("markup.undo")} title={t("markup.undo")} disabled={sending}
          onClick={() => { setNote(null); setMarks(marks.slice(0, -1)); }}><Undo2 size={14} /></button>
        <button type="button" className="table-action px-2 text-sm" disabled={sending} onClick={() => { setNote(null); setMarks([]); }}>{t("markup.clear")}</button>
        <Button size="sm" variant="primary" disabled={sending} onClick={() => void send()}>{sending ? t("markup.sending") : t("markup.send")}</Button>
      </>}
    </div>}
  </div>;
}
