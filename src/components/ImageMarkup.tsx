import { usePageHold } from "@/lib/page-hold";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Brush, MessageCircle, PencilLine, Undo2 } from "lucide-react";

import { CommentBox, useCommentRecipient } from "./CommentBox";
import type { StageConversation } from "./file-stage/conversation";
import { StagePillButton } from "./file-stage/StageHeader";
import { areaRect } from "./file-stage/comment-target";
import { useStage, useStageJump, useStageKeys } from "./file-stage/stage-context";
import { Button } from "./ui/Button";
import { RoundButton } from "./ui/RoundButton";
import { SegmentedControl } from "./ui/SegmentedControl";
import { usePanZoom } from "@/hooks/use-pan-zoom";
import { cn } from "@/lib/cn";
import { uploadDraftImage } from "@/lib/draft-images";
import { appendComposerDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import {
  addMark, boxBetween, commentMarks, extendTrail, isCommentMark, LINE_WIDTH, linePath, MARK_NOTE_MAX, markColor, markedUpName,
  markedUpPicture, markForGesture, markupRequest, moveMark, movedEnough, PIN_LABEL_AT, PIN_PATH, PIN_SIZE, pinPlace, pinStacks, SAVED_BOX, setMarkNote,
  type CommentMark, type Gesture, type Mark, type MarkupPoint, type PictureSize,
} from "@/lib/image-markup";

/** Where a marked-up picture goes: the composer of the conversation behind the stage, then `done`. */
export interface MarkupTarget { conversation: StageConversation; done: () => void }

interface Press extends Gesture { pointerId: number; origin: { x: number; y: number } }
interface OpenNote { id: string; original: string }

let nextMark = 0;

/** Longer than an animated zoom, which moves the picture without a callback on each frame. */
const FOLLOW_MS = 260;

interface PictureBox extends PictureSize { left: number; top: number }

/** Where the picture is drawn inside `frame`, zoom and pan included. The returned `follow` runs when it starts moving. */
function usePictureBox(frame: RefObject<HTMLElement | null>, picture: RefObject<HTMLImageElement | null>) {
  const [box, setBox] = useState<PictureBox | null>(null);
  const until = useRef(0);
  const pending = useRef(0);
  const measure = useCallback(() => {
    const around = frame.current?.getBoundingClientRect(), at = picture.current?.getBoundingClientRect();
    if (!around || !at) return;
    const next = at.width ? { left: at.left - around.left, top: at.top - around.top, width: at.width, height: at.height } : null;
    setBox((current) => current && next && current.left === next.left && current.top === next.top && current.width === next.width && current.height === next.height ? current : next);
  }, [frame, picture]);
  const follow = useCallback(() => {
    until.current = performance.now() + FOLLOW_MS;
    if (pending.current) return;
    const draw = () => {
      measure();
      pending.current = performance.now() < until.current ? requestAnimationFrame(draw) : 0;
    };
    pending.current = requestAnimationFrame(draw);
  }, [measure]);
  useLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [frame.current, picture.current]) if (element) observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(pending.current); pending.current = 0; };
  }, [measure, frame, picture]);
  return { box, follow };
}

const NOTE_GAP_PX = 8;
const NOTE_WIDTH_PX = 360;
const NOTE_ROOM_PX = 160;

/** Under the pin, or over it when the room below ends, and never past the picture's frame. */
function notePlace(mark: CommentMark, box: PictureBox, frame: PictureSize): { style: CSSProperties; below: boolean } {
  const pin = pinPlace(mark, { width: PIN_SIZE / box.width, height: PIN_SIZE / box.height });
  const left = box.left + pin.x * box.width, top = box.top + pin.y * box.height;
  const under = top + PIN_SIZE + NOTE_GAP_PX;
  const below = under + NOTE_ROOM_PX <= frame.height;
  return {
    below,
    style: { left: Math.max(NOTE_GAP_PX, Math.min(left, frame.width - NOTE_WIDTH_PX - NOTE_GAP_PX)), ...(below ? { top: under } : { bottom: frame.height - top + NOTE_GAP_PX }) },
  };
}

const PIN_FAN_STEP_PX = 30;

function PinGlyph({ color, className, style }: { color: string; className?: string; style?: CSSProperties }) {
  return <svg aria-hidden="true" viewBox={`0 0 ${PIN_SIZE} ${PIN_SIZE}`} width={PIN_SIZE} height={PIN_SIZE} style={style}
    className={cn("absolute inset-0 overflow-visible drop-shadow-sm", className)}>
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
      className={cn("pointer-events-none absolute z-20 hidden w-max max-w-60 overflow-hidden rounded-4xl px-3 py-[7px] text-start text-sm/5 font-normal break-words whitespace-pre-wrap text-white",
        "max-h-75 shadow-popup ring-2 ring-raised animate-pin-note-in group-hover/pin:block group-focus-visible/pin:block",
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
            fill={markColor(mark.color, SAVED_BOX.fill)} stroke={markColor(mark.color)} {...(mark.id === openNote ? { strokeWidth: 2 } : { strokeWidth: SAVED_BOX.width, strokeDasharray: SAVED_BOX.dash.join(" ") })} />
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
          className="absolute z-1 flex gap-1.5 rounded-4xl bg-raised py-1.5 ps-[7px] pe-2 shadow-popup ring-1 ring-hairline animate-fade-in">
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

function ToolName({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <span className="flex items-center gap-1.5">{icon}<span className="max-sm:sr-only">{children}</span></span>;
}

/** Below this a picture is drawn larger than it is, so a small one can still be marked and commented on. */
const SMALLEST_SIDE_PX = 160;

/** A picture in the file stage: a click, the wheel or a pinch zooms it where the pointer is and a drag moves it. Marking it
 * up puts comments and pencil lines on it, then sends a marked-up copy to the conversation with a request to edit it. */
export function MarkablePicture({ source, picture, name, target, onUnreadable }: {
  source: string; picture: Blob; name: string; target: MarkupTarget | null; onUnreadable: () => void;
}) {
  const { markupSlot, commenting, setCommenting, close, holdPicture } = useStage();
  const frame = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const { box: shown, follow } = usePictureBox(frame, image);
  const [grown, setGrown] = useState<CSSProperties>();
  const [armed, setArmed] = useState(false);
  const [drawing, setDrawing] = useState(true);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [press, setPress] = useState<Press | null>(null);
  const [note, setNote] = useState<OpenNote | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState(false);
  const layer = useRef<HTMLDivElement>(null);
  const recipient = useCommentRecipient(target?.conversation ?? null);
  const zoom = usePanZoom({ clickZoom: 2.5, pointerBusy: armed, onMove: follow });
  const onMovePin = useCallback((start: CommentMark, by: MarkupPoint) =>
    setMarks((current) => current.map((mark) => mark.id === start.id ? moveMark(start, by) : mark)), []);
  const removeMark = (id: string) => {
    setMarks((current) => current.filter((mark) => mark.id !== id));
    if (note?.id === id) setNote(null);
    layer.current?.focus({ preventScroll: true });
  };

  useEffect(() => { setMarks([]); setNote(null); setArmed(false); }, [source]);
  useEffect(() => { if (armed && !note) layer.current?.focus({ preventScroll: true }); }, [armed, note]);
  useEffect(() => { if (commenting) { setArmed(false); setNote(null); } }, [commenting]);
  const marking = armed || marks.length > 0;
  usePageHold(marking);
  useEffect(() => {
    holdPicture(marking);
    return () => holdPicture(false);
  }, [marking, holdPicture]);
  useStageJump(({ spot: { area } }) => {
    const at = image.current;
    if (!shown || !at) return null;
    return { rects: () => area ? [areaRect(at, area)] : [] };
  });
  useStageKeys((event) => {
    if (event.key === "Escape" && armed) {
      if (press) setPress(null);
      else setArmed(false);
      return true;
    }
    return zoom.pressKey(event);
  });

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
    if (!press || press.pointerId !== event.pointerId || !shown) return;
    const end = pointAt(event);
    const dragged = press.dragged || movedEnough(press.origin, { x: event.clientX, y: event.clientY });
    setPress({ ...press, end, dragged, trail: press.drawing && dragged ? extendTrail(press.trail, end, shown) : press.trail });
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!press || press.pointerId !== event.pointerId || !shown) return;
    setPress(null);
    const made = markForGesture({ ...press, end: pointAt(event) }, shown);
    if (!made) return;
    const id = `mark-${(nextMark += 1)}`;
    setMarks(addMark(marks, made, id));
    if (made.kind !== "line") setNote({ id, original: "" });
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
  const place = shown && frame.current && openMark && isCommentMark(openMark) ? notePlace(openMark, shown, { width: frame.current.offsetWidth, height: frame.current.offsetHeight }) : null;
  const arm = () => { setArmed(!armed); setDrawing(true); setNote(null); setCommenting(false); };

  return <div ref={frame} className="relative min-h-0 flex-1 overflow-hidden">
    {target && markupSlot && createPortal(
      <RoundButton label={t(armed ? "markup.stop" : "markup.start")} title={t(armed ? "markup.stop" : "markup.startHint")} aria-pressed={armed} icon={<PencilLine size={17} />} onClick={arm}
        className={armed ? "bg-accent/15 text-accent-text" : undefined} />, markupSlot,
    )}
    <div ref={zoom.viewportRef} role="group" aria-label={t("document.frameTitle", { name })} data-zoomed={zoom.zoomed ? "" : undefined}
      onClick={(event) => { if (event.target === event.currentTarget && !armed) close(); }}
      className="stage-frame absolute inset-0 flex items-center justify-center overflow-hidden">
      <div ref={zoom.contentRef} className="flex">
        <img ref={image} src={source} alt={name} onError={onUnreadable} draggable={false} style={grown}
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
            const longest = Math.max(naturalWidth, naturalHeight);
            setGrown(longest && longest < SMALLEST_SIDE_PX ? { width: naturalWidth * SMALLEST_SIDE_PX / longest } : undefined);
          }}
          className="max-h-[100cqh] max-w-[100cqw] rounded-lg object-contain ring-[0.5px] ring-line select-none" />
      </div>
    </div>
    {marking && shown && <div ref={layer} role={armed ? "application" : undefined} aria-label={armed ? drawing ? t("markup.drawStart") : t("markup.layer", { name }) : undefined}
      tabIndex={armed ? 0 : undefined} data-markup-layer={armed ? "drawing" : "idle"}
      onPointerDown={armed ? onPointerDown : undefined} onPointerMove={armed ? onPointerMove : undefined} onPointerUp={armed ? onPointerUp : undefined}
      onPointerCancel={() => setPress(null)}
      style={{ left: shown.left, top: shown.top, width: shown.width, height: shown.height, touchAction: armed ? "none" : undefined }}
      className={cn("absolute focus-visible:outline-none!", armed ? "cursor-crosshair" : "pointer-events-none [&_button]:pointer-events-auto")}>
      <MarksLayer marks={marks} press={press} size={shown} openNote={note?.id ?? null} sending={sending} onMove={onMovePin} onRemove={removeMark} onOpen={(id) => {
        const mark = marks.find((each) => each.id === id);
        if (mark && isCommentMark(mark)) { setCommenting(false); setArmed(true); setNote({ id, original: mark.note }); }
      }} />
    </div>}
    {place && openMark && isCommentMark(openMark) && <CommentBox key={openMark.id} id={openMark.id} label={t(note?.original ? "markup.noteEdit" : "markup.notePlaceholder")}
      fieldLabel={t("markup.noteAria", { number: comments.indexOf(openMark) + 1 })} text={openMark.note} maxLength={MARK_NOTE_MAX} recipient={recipient}
      onText={(text) => setMarks((current) => setMarkNote(current, openMark.id, text))} onSave={() => closeNote(true)} onCancel={() => closeNote(false)}
      onRemove={note?.original ? () => removeMark(openMark.id) : undefined} onEmptyBackspace={() => removeMark(openMark.id)}
      style={place.style} className={place.below ? "origin-top-left" : "origin-bottom-left"} />}
    {target && marking && <div role="toolbar" aria-label={t("markup.tools")} data-markup-bar data-stage-chrome
      className="absolute bottom-(--stage-floor) left-1/2 z-[1] flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-1 rounded-full bg-composer py-1 ps-4 pe-1 shadow-popup ring-[0.5px] ring-line">
      <p className="me-1 min-w-0 truncate text-sm text-ink-secondary" aria-live="polite">
        {problem ? <span role="alert" className="text-danger">{t("markup.failed")}</span>
          : marks.length ? <>{t("markup.count", { count: marks.length })}{comments.length > 0 && <span className="text-ink-tertiary max-lg:hidden"> · {t("markup.pinHint")}</span>}</>
          : t(drawing ? "markup.drawStart" : "markup.hint")}
      </p>
      {armed && <SegmentedControl size="sm" label={t("markup.tools")} value={drawing ? "draw" : "comment"} onChange={(tool) => { closeNote(true); setDrawing(tool === "draw"); }} attr="data-markup-tool"
        options={[
          { value: "draw", title: t("markup.drawHint"), label: <ToolName icon={<Brush size={14} />}>{t("markup.draw")}</ToolName> },
          { value: "comment", label: <ToolName icon={<MessageCircle size={14} />}>{t("stage.comment")}</ToolName> },
        ]} />}
      {marks.length > 0 && <>
        <StagePillButton label={t("markup.undo")} disabled={sending} onClick={() => { setNote(null); setMarks(marks.slice(0, -1)); }}><Undo2 size={15} /></StagePillButton>
        <StagePillButton label={t("markup.clear")} disabled={sending} onClick={() => { setNote(null); setMarks([]); }}>{t("markup.clear")}</StagePillButton>
        <Button size="sm" variant="primary" pending={sending} onClick={() => void send()} className="rounded-full">{t(sending ? "markup.sending" : "markup.send")}</Button>
      </>}
    </div>}
  </div>;
}
