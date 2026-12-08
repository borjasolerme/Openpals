import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Brush, Check, Mic, PencilLine, Trash2, Undo2 } from "lucide-react";

import type { StageConversation } from "./file-stage/FileStage";
import { BotAvatar, InitialsAvatar } from "./Avatar";
import { SIMPLE_COMPOSER, SIMPLE_CONTROL, slotColors } from "./composer-simple";
import { useDesktopCapabilities } from "./DesktopCapabilities";
import { Button } from "./ui/Button";
import { cn } from "@/lib/cn";
import { uploadDraftImage } from "@/lib/draft-images";
import { appendComposerDraft } from "@/lib/drafts";
import type { BotButton } from "@/lib/bot-button";
import { t } from "@/lib/i18n";
import { useComposerDictation } from "@/lib/use-composer-dictation";
import { useStore } from "@/state/store";
import {
  addMark, boxBetween, commentMarks, extendTrail, isCommentMark, LINE_WIDTH, linePath, MARK_NOTE_MAX, markColor, markedUpName,
  markedUpPicture, markForGesture, markupRequest, moveMark, movedEnough, PIN_LABEL_AT, PIN_PATH, PIN_SIZE, pinPlace, pinStacks, setMarkNote,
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

/** Who a marked-up picture's comments go to, shown in the comment box the way the composer shows it. */
interface Recipient { name: string; face: ReactNode; button: BotButton }

function useRecipient(conversation: StageConversation | undefined): Recipient | null {
  const { state } = useStore();
  if (!conversation) return null;
  if (conversation.ownerType === "group") {
    const group = state.groups.find((each) => each.id === conversation.ownerId);
    return group ? { name: group.name, face: <InitialsAvatar initials={group.name.slice(0, 1).toUpperCase()} size={28} />, button: slotColors(undefined, true).button } : null;
  }
  const bot = state.bots.find((each) => each.id === conversation.ownerId);
  return bot ? { name: bot.name, face: <BotAvatar bot={bot} size={28} label="" />, button: slotColors(bot.color, false).button } : null;
}

const NOTE_LINE_PX = 20;
const NOTE_MAX_LINES = 6;

function GlyphSwap({ shown, glyphs }: { shown: string; glyphs: Record<string, ReactNode> }) {
  return <span className="grid place-items-center">
    {Object.entries(glyphs).map(([name, glyph]) => <span key={name} aria-hidden="true"
      className={cn("col-start-1 row-start-1 transition-[opacity,scale] duration-150 ease-out", name === shown ? "scale-100 opacity-100" : "scale-50 opacity-0")}>{glyph}</span>)}
  </span>;
}

function NoteEditor({ mark, number, size, editing, recipient, onChange, onDone, onCancel, onRemove }: {
  mark: CommentMark; number: number; size: PictureSize; editing: boolean; recipient: Recipient | null;
  onChange: (id: string, note: string) => void; onDone: () => void; onCancel: () => void; onRemove: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [tall, setTall] = useState(false);
  const { capabilities } = useDesktopCapabilities();
  const onText = useCallback((text: string) => onChange(mark.id, text), [onChange, mark.id]);
  const dictation = useComposerDictation({ draftId: `markup:${mark.id}`, text: mark.note, onText, available: capabilities.dictation.available });
  useEffect(() => field.current?.focus({ preventScroll: true }), [mark.id]);
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, NOTE_LINE_PX * NOTE_MAX_LINES)}px`;
    setTall(input.scrollHeight > NOTE_LINE_PX * 1.5 || mark.note.includes("\n"));
  }, [mark.note]);

  const place = pinPlace(mark, { width: PIN_SIZE / size.width, height: PIN_SIZE / size.height });
  const below = place.y * size.height + PIN_SIZE + 6;
  const fitsBelow = below + 52 <= size.height;
  const empty = !mark.note.trim();
  const dictates = empty && capabilities.dictation.available;
  const shown = dictation.recording || dictates ? "mic" : "check";
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if ((event.key === "Backspace" || event.key === "Delete") && !mark.note && !event.nativeEvent.isComposing) {
      event.preventDefault();
      dictation.stop();
      onRemove();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (dictation.recording) dictation.stop();
      else onCancel();
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (dictation.recording) dictation.stop();
      onDone();
    }
  };
  const onMain = () => {
    if (shown === "check") { onDone(); return; }
    dictation.toggle();
    field.current?.focus({ preventScroll: true });
  };
  const mainLabel = dictation.recording ? t("composer.dictation.stop") : dictates ? t("composer.dictation.start") : t("markup.noteSave");

  return <div role="dialog" aria-label={editing ? t("markup.noteEdit") : t("markup.notePlaceholder")} data-markup-note
    onPointerDown={(event) => event.stopPropagation()}
    style={{ left: Math.max(0, Math.min(place.x * size.width, size.width - 360)), ...(fitsBelow ? { top: below } : { bottom: size.height - place.y * size.height + 6 }) }}
    className={cn("absolute z-10 w-90 max-w-[calc(100%-16px)] cursor-default animate-pop-in", fitsBelow ? "origin-top-left" : "origin-bottom-left")}>
    <div className={cn(SIMPLE_COMPOSER, "flex min-h-11 items-end gap-2", tall ? "rounded-[18px]" : "rounded-[22px]")}>
      {recipient && <span role="img" aria-label={t("markup.sendsTo", { name: recipient.name })} className="flex size-7 shrink-0">{recipient.face}</span>}
      <textarea ref={field} rows={1} value={mark.note} maxLength={MARK_NOTE_MAX} placeholder={t("markup.notePlaceholder")} aria-label={t("markup.noteAria", { number })}
        onChange={(event) => onChange(mark.id, event.target.value)} onKeyDown={onKeyDown} readOnly={dictation.recording}
        className="min-h-7 min-w-0 flex-1 resize-none bg-transparent py-1 text-sm/5 text-ink outline-none placeholder:text-ink-tertiary" />
      {!empty && !dictation.recording && <kbd aria-hidden="true" className="flex h-7 shrink-0 items-center px-0.5 font-sans text-sm text-ink-tertiary animate-fade-in">↵</kbd>}
      {editing && <button type="button" className="flex size-7 shrink-0 items-center justify-center rounded-full text-danger hover:bg-danger/10"
        aria-label={t("markup.remove")} title={t("markup.remove")} onClick={onRemove}><Trash2 size={14} aria-hidden="true" /></button>}
      <button type="button" aria-label={mainLabel} title={mainLabel} disabled={shown === "check" && empty} onClick={onMain}
        style={shown === "check" ? recipient?.button.style : undefined}
        className={cn("flex size-7 shrink-0 items-center justify-center rounded-full transition-colors duration-150 disabled:cursor-default disabled:opacity-40",
          dictation.recording ? "animate-pulse bg-danger/20 text-danger"
            : shown === "mic" ? SIMPLE_CONTROL
            : recipient ? recipient.button.className : "bg-accent text-accent-ink")}>
        <GlyphSwap shown={shown} glyphs={{
          mic: <Mic size={16} strokeWidth={1.75} absoluteStrokeWidth className="[&_rect]:fill-current" />,
          check: <Check size={16} strokeWidth={1.75} absoluteStrokeWidth />,
        }} />
      </button>
    </div>
    {dictation.speechError && <p role="alert" className="mt-1 px-3 text-xs text-danger">{dictation.speechError}</p>}
  </div>;
}

const PIN_FAN_STEP_PX = 30;

function PinGlyph({ color, className, style }: { color: string; className?: string; style?: CSSProperties }) {
  return <svg aria-hidden="true" viewBox={`0 0 ${PIN_SIZE} ${PIN_SIZE}`} width={PIN_SIZE} height={PIN_SIZE} style={style}
    className={cn("absolute inset-0 overflow-visible drop-shadow-[0_2px_3px_rgb(0_0_0/0.2)]", className)}>
    <path d={PIN_PATH} fill={color} stroke="var(--color-raised)" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke" />
  </svg>;
}

function PinLabel({ children }: { children: ReactNode }) {
  return <span aria-hidden="true" style={{ left: PIN_LABEL_AT.x - PIN_SIZE / 2, top: PIN_LABEL_AT.y - 6 }}
    className="absolute w-full text-center text-xs/3 font-semibold tabular-nums text-white">{children}</span>;
}

interface PinDrag { pointerId: number; origin: { x: number; y: number }; start: CommentMark; moved: boolean }

const ARROWS: Record<string, MarkupPoint> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

/** A comment's pin: a click opens its comment, a drag or the arrow keys move it (Shift for bigger steps), Delete removes it. */
function Pin({ mark, number, at, fanFrom, size, opensUp, opensLeft, open, sending, onOpen, onMove, onRemove }: {
  mark: CommentMark; number: number; at?: { x: number; y: number }; fanFrom?: number; size: PictureSize; opensUp: boolean; opensLeft: boolean;
  open: boolean; sending: boolean; onOpen: (id: string) => void; onMove: (start: CommentMark, by: MarkupPoint) => void; onRemove: (id: string) => void;
}) {
  const drag = useRef<PinDrag | null>(null);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const note = mark.note.trim();
  const movable = Boolean(at) && !sending;
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!movable || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, origin: { x: event.clientX, y: event.clientY }, start: mark, moved: false };
    dragged.current = false;
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const press = drag.current;
    if (!press || press.pointerId !== event.pointerId) return;
    const now = { x: event.clientX, y: event.clientY };
    if (!press.moved && !movedEnough(press.origin, now)) return;
    if (!press.moved) setDragging(true);
    press.moved = true;
    onMove(press.start, { x: (now.x - press.origin.x) / size.width, y: (now.y - press.origin.y) / size.height });
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    dragged.current = drag.current.moved;
    drag.current = null;
    setDragging(false);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const arrow = ARROWS[event.key];
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onRemove(mark.id);
    } else if (arrow && movable) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      onMove(mark, { x: (arrow.x * step) / size.width, y: (arrow.y * step) / size.height });
    }
  };
  return <button type="button" data-markup-badge={number}
    aria-label={note ? t("markup.badgeNoteAria", { number, note }) : t("markup.badgeAria", { number })}
    aria-keyshortcuts="Delete ArrowLeft ArrowRight ArrowUp ArrowDown"
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} onKeyDown={onKeyDown}
    onClick={() => { if (dragged.current) dragged.current = false; else onOpen(mark.id); }}
    style={{ ...(at ? { left: at.x, top: at.y } : { "--pin-fan-from": `${fanFrom ?? 0}px` }), width: PIN_SIZE, height: PIN_SIZE } as CSSProperties}
    className={cn("group/pin shrink-0 rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
      at ? "absolute touch-none" : "relative", movable && (dragging ? "z-10 cursor-grabbing" : "cursor-grab"),
      sending ? "animate-pin-pulse" : at ? "origin-[1px_23px] animate-pin-in" : "animate-pin-fan")}>
    <PinGlyph color={markColor(mark.color)} className="transition-[filter] duration-120 group-hover/pin:brightness-110" />
    <PinLabel>{number}</PinLabel>
    {note && !open && !dragging && <span aria-hidden="true"
      className={cn("pointer-events-none absolute z-20 hidden w-max max-w-60 overflow-hidden rounded-[18px] px-3 py-[7px] text-start text-sm/5 font-normal break-words whitespace-pre-wrap text-white",
        "max-h-75 shadow-[0_0_0_2px_var(--color-raised),var(--shadow-popup)] animate-pin-note-in group-hover/pin:block group-focus-visible/pin:block",
        opensUp ? "bottom-full mb-1.5" : "top-full mt-1.5", opensLeft ? "end-0" : "start-0",
        opensUp ? (opensLeft ? "origin-bottom-right" : "origin-bottom-left") : (opensLeft ? "origin-top-right" : "origin-top-left"))}
      style={{ backgroundColor: markColor(mark.color) }}>{note}</span>}
  </button>;
}

function MarksLayer({ marks, press, size, openNote, sending, onOpen, onMove, onRemove }: {
  marks: readonly Mark[]; press: Press | null; size: PictureSize; openNote: string | null; sending: boolean; onOpen: (id: string) => void;
  onMove: (start: CommentMark, by: MarkupPoint) => void; onRemove: (id: string) => void;
}) {
  const [fanned, setFanned] = useState<string | null>(null);
  const fan = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fanned) return;
    const fold = (event: PointerEvent) => { if (!fan.current?.contains(event.target as Node)) setFanned(null); };
    document.addEventListener("pointerdown", fold, true);
    return () => document.removeEventListener("pointerdown", fold, true);
  }, [fanned]);

  const box = press?.dragged && !press.drawing ? boxBetween(press.start, press.end) : null;
  const comments = commentMarks(marks);
  const places = comments.map((mark) => {
    const place = pinPlace(mark, { width: PIN_SIZE / size.width, height: PIN_SIZE / size.height });
    return { x: place.x * size.width, y: place.y * size.height };
  });
  const pin = (index: number, at?: { x: number; y: number }, fanFrom?: number) => {
    const mark = comments[index]!;
    const where = places[index]!;
    return <Pin key={mark.id} mark={mark} number={index + 1} at={at} opensUp={where.y > size.height / 2} opensLeft={where.x > size.width / 2}
      fanFrom={fanFrom} size={size} open={mark.id === openNote} sending={sending} onOpen={(id) => { setFanned(null); onOpen(id); }}
      onMove={onMove} onRemove={onRemove} />;
  };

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
    {pinStacks(places, PIN_SIZE).map((stack) => {
      const top = stack.at(-1)!;
      const key = comments[stack[0]!]!.id;
      if (stack.length === 1) return pin(top, places[top]);
      const at = places[stack[0]!]!;
      if (fanned === key) {
        const width = stack.length * PIN_SIZE + (stack.length - 1) * 6 + 15;
        return <div key={key} ref={fan} role="group" aria-label={t("markup.stack", { count: stack.length })} data-markup-fan
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setFanned(null); } }}
          style={{ left: Math.max(0, Math.min(at.x - 7, size.width - width)), top: Math.max(0, at.y - 6) }}
          className="absolute z-1 flex gap-1.5 rounded-[18px] bg-raised py-1.5 ps-[7px] pe-2 shadow-[var(--shadow-popup),0_0_0_1px_var(--color-hairline)] animate-fade-in">
          {stack.map((index, order) => pin(index, undefined, order * -PIN_FAN_STEP_PX))}
        </div>;
      }
      const color = markColor(comments[top]!.color);
      return <button key={key} type="button" data-markup-stack={stack.length} aria-label={t("markup.stack", { count: stack.length })} aria-expanded={false}
        onPointerDown={(event) => event.stopPropagation()} onClick={() => setFanned(key)}
        style={{ left: at.x, top: at.y, width: PIN_SIZE, height: PIN_SIZE }}
        className={cn("group/pin absolute origin-[1px_23px] rounded-full outline-none animate-pin-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus", sending && "animate-pin-pulse")}>
        <PinGlyph color={`color-mix(in srgb, ${color} 34%, var(--color-raised))`} style={{ transform: "translate(8px, -6px)" }} />
        <PinGlyph color={`color-mix(in srgb, ${color} 62%, var(--color-raised))`} style={{ transform: "translate(4px, -3px)" }} />
        <PinGlyph color={color} className="transition-[filter] duration-120 group-hover/pin:brightness-110" />
        <PinLabel>{stack.length}</PinLabel>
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
  const recipient = useRecipient(target?.conversation);
  const onNoteText = useCallback((id: string, text: string) => setMarks((current) => setMarkNote(current, id, text)), []);
  const onMovePin = useCallback((start: CommentMark, by: MarkupPoint) =>
    setMarks((current) => current.map((mark) => mark.id === start.id ? moveMark(start, by) : mark)), []);
  const removeMark = (id: string) => {
    setMarks((current) => current.filter((mark) => mark.id !== id));
    if (note?.id === id) setNote(null);
    layer.current?.focus({ preventScroll: true });
  };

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
        <MarksLayer marks={marks} press={press} size={size} openNote={note?.id ?? null} sending={sending} onMove={onMovePin} onRemove={removeMark} onOpen={(id) => {
          const mark = marks.find((each) => each.id === id);
          if (mark && isCommentMark(mark)) { setArmed(true); setNote({ id, original: mark.note }); }
        }} />
        {openMark && isCommentMark(openMark) && <NoteEditor key={openMark.id} mark={openMark} number={comments.indexOf(openMark) + 1} size={size}
          editing={Boolean(note?.original)} recipient={recipient}
          onChange={onNoteText} onDone={() => closeNote(true)} onCancel={() => closeNote(false)}
          onRemove={() => removeMark(openMark.id)} />}
      </div>}
    </div>
    {target && (armed || marks.length > 0) && <div role="toolbar" aria-label={t("markup.tools")} data-markup-bar
      className="flex shrink-0 flex-wrap items-center gap-2 border-t border-hairline/40 bg-panel px-3 py-2">
      <p className="min-w-0 flex-1 text-sm text-ink-secondary" aria-live="polite">
        {problem ? <span role="alert" className="text-danger">{t("markup.failed")}</span>
          : marks.length ? <>{t("markup.count", { count: marks.length })}{comments.length > 0 && <span className="text-ink-tertiary"> · {t("markup.pinHint")}</span>}</>
          : t("markup.hint")}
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
