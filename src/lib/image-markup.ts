import { IMAGE_MAX_BYTES } from "./composer-attachments";

/** A point on a picture, as fractions of its width and height. */
export interface MarkupPoint { x: number; y: number }
export interface MarkupBox { x: number; y: number; width: number; height: number }

/** A mark as a gesture makes it, before it has an id and a colour. */
export type MarkShape =
  | { kind: "spot"; at: MarkupPoint; note: string }
  | { kind: "box"; box: MarkupBox; note: string }
  | { kind: "line"; points: MarkupPoint[] };
export type Mark = MarkShape & { id: string; color: number };
export type CommentMark = Extract<Mark, { kind: "spot" | "box" }>;

export interface PictureSize { width: number; height: number }

export const MARK_NOTE_MAX = 280;
export const MARKS_MAX = 64;
export const MARKED_UP_MAX_SIDE = 2048;
/** How far the pointer moves, in screen pixels, before a press becomes a drag. */
export const DRAG_START_PX = 5;
/** The smallest box, in screen pixels on each side; anything smaller counts as a spot. */
export const BOX_MIN_PX = 8;
const LINE_STEP_PX = 1.5;

const PALETTE = [
  [58, 150, 221], [155, 89, 182], [39, 174, 96], [242, 153, 74], [0, 184, 169], [219, 68, 134], [235, 87, 87], [170, 175, 18],
] as const;

export function markColor(color: number, alpha = 1): string {
  const [red, green, blue] = PALETTE[color % PALETTE.length]!;
  return alpha >= 1 ? `rgb(${red}, ${green}, ${blue})` : `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function isCommentMark(mark: Mark): mark is CommentMark {
  return mark.kind !== "line";
}

/** The marks that carry a numbered comment, in the order their numbers read. */
export function commentMarks(marks: readonly Mark[]): CommentMark[] {
  return marks.filter(isCommentMark);
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function clampPoint(point: MarkupPoint): MarkupPoint {
  return { x: clamp(point.x), y: clamp(point.y) };
}

export function boxBetween(start: MarkupPoint, end: MarkupPoint): MarkupBox {
  const a = clampPoint(start);
  const b = clampPoint(end);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

export interface Gesture { start: MarkupPoint; end: MarkupPoint; trail: MarkupPoint[]; dragged: boolean; drawing: boolean }

/** What a finished press on the picture adds: a press without a drag is a spot, a drag draws a box or, with the
 * pencil, a line. `shown` is the picture's size on screen, which decides whether a box is big enough to keep. */
export function markForGesture(gesture: Gesture, shown: PictureSize): MarkShape | null {
  if (!gesture.dragged) return gesture.drawing ? null : { kind: "spot", at: clampPoint(gesture.start), note: "" };
  if (gesture.drawing) return gesture.trail.length > 1 ? { kind: "line", points: gesture.trail.map(clampPoint) } : null;
  const box = boxBetween(gesture.start, gesture.end);
  return box.width * shown.width >= BOX_MIN_PX && box.height * shown.height >= BOX_MIN_PX ? { kind: "box", box, note: "" } : null;
}

/** Adds a point to a pencil line once the pointer has moved far enough on screen. */
export function extendTrail(trail: MarkupPoint[], point: MarkupPoint, shown: PictureSize): MarkupPoint[] {
  const last = trail.at(-1);
  if (last && Math.hypot((point.x - last.x) * shown.width, (point.y - last.y) * shown.height) < LINE_STEP_PX) return trail;
  return [...trail, point];
}

export function movedEnough(from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_START_PX;
}

/** Adds a mark with the next id and colour, keeping only the latest MARKS_MAX. */
export function addMark(marks: readonly Mark[], mark: MarkShape, id: string): Mark[] {
  const used = new Set(marks.map((each) => each.color));
  let color = marks.length;
  for (let index = 0; index < PALETTE.length; index += 1) if (!used.has(index)) { color = index; break; }
  return [...marks, { ...mark, id, color }].slice(-MARKS_MAX);
}

export function setMarkNote(marks: readonly Mark[], id: string, note: string): Mark[] {
  const text = note.slice(0, MARK_NOTE_MAX);
  return marks.map((mark) => mark.id === id && isCommentMark(mark) ? { ...mark, note: text } : mark);
}

/** The comment moved by `by`, as fractions of the picture: a spot moves to its new point, a box keeps its size; either
 * way it stays on the picture. */
export function moveMark(mark: CommentMark, by: MarkupPoint): CommentMark {
  if (mark.kind === "spot") return { ...mark, at: clampPoint({ x: mark.at.x + by.x, y: mark.at.y + by.y }) };
  const { box } = mark;
  const x = Math.min(Math.max(box.x + by.x, 0), 1 - box.width);
  const y = Math.min(Math.max(box.y + by.y, 0), 1 - box.height);
  return { ...mark, box: { ...box, x, y } };
}

/** Where a comment's pin sits, as fractions of the picture: on a spot its tail points at the spot, on a box it sits
 * on the top right corner; either way it stays inside the picture. */
export function pinPlace(mark: CommentMark, pin: PictureSize): MarkupPoint {
  const corner = mark.kind === "spot" ? mark.at : { x: mark.box.x + mark.box.width, y: mark.box.y };
  const left = mark.kind === "spot" ? corner.x : corner.x - pin.width / 2;
  const top = corner.y - pin.height;
  return { x: Math.min(Math.max(left, 0), 1 - pin.width), y: Math.min(Math.max(top, 0), 1 - pin.height) };
}

/** Groups pins that sit within `reach` of each other, in pixels, into stacks of their indices, in order. */
export function pinStacks(places: readonly MarkupPoint[], reach: number): number[][] {
  const stacks: number[][] = [];
  places.forEach((place, index) => {
    const near = stacks.find((stack) => {
      const first = places[stack[0]!]!;
      return Math.abs(first.x - place.x) < reach && Math.abs(first.y - place.y) < reach;
    });
    if (near) near.push(index);
    else stacks.push([index]);
  });
  return stacks;
}

/** The request that goes with the marked-up picture, or null when there is nothing marked. */
export function markupRequest(marks: readonly Mark[]): string | null {
  const comments = commentMarks(marks);
  const drawn = marks.some((mark) => mark.kind === "line");
  if (!comments.length && !drawn) return null;
  const lines = ["Edit the attached picture where I marked it up."];
  if (drawn) lines.push("My pencil lines show where to make the change.");
  if (comments.length) {
    lines.push("Each number is a comment: a number on a dashed box is about everything in the box, a number on its own points at one spot.");
    comments.forEach((mark, index) => {
      const note = mark.note.trim().replace(/\s+/g, " ");
      lines.push(`${index + 1}. ${note || (mark.kind === "spot" ? "(change this spot)" : "(change this area)")}`);
    });
  }
  lines.push("Keep everything I didn't mark the same, and don't draw my marks into the result.");
  return lines.join("\n");
}

/** The marked-up picture's own size: the original's, scaled down so its longer side is at most MARKED_UP_MAX_SIDE. */
export function markedUpSize(original: PictureSize): PictureSize {
  const scale = Math.min(1, MARKED_UP_MAX_SIDE / Math.max(original.width, original.height));
  return { width: Math.max(1, Math.round(original.width * scale)), height: Math.max(1, Math.round(original.height * scale)) };
}

/** How much thicker lines and numbers are drawn on a picture of this size than on a 400 pixel one. */
export function markupScale(size: PictureSize): number {
  return Math.max(1, Math.min(size.width, size.height) / 400);
}

export const LINE_WIDTH = 3;
/** A finished box, lighter than the one being drawn so the picture shows through. */
export const SAVED_BOX = { fill: 0.08, width: 1, dash: [3, 2] };
export const PIN_SIZE = 24;
/** A speech bubble in a PIN_SIZE square, its tail at the bottom left; its round body is centred on PIN_LABEL_AT. */
export const PIN_PATH = "M1 23 L2.63 14.59 A10.5 10.5 0 1 1 8.91 20.87 Z";
export const PIN_LABEL_AT = { x: 12.5, y: 11 } as const;

export function linePath(points: readonly MarkupPoint[], size: PictureSize): string {
  return points.map((point, index) => `${index ? "L" : "M"}${(point.x * size.width).toFixed(1)} ${(point.y * size.height).toFixed(1)}`).join(" ");
}

function paintMark(context: CanvasRenderingContext2D, mark: Mark, size: PictureSize, scale: number): void {
  context.save();
  if (mark.kind === "line") {
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = LINE_WIDTH * scale;
    context.strokeStyle = markColor(mark.color, 0.92);
    context.stroke(new Path2D(linePath(mark.points, size)));
  } else if (mark.kind === "box") {
    const { x, y, width, height } = mark.box;
    context.beginPath();
    context.roundRect(x * size.width, y * size.height, width * size.width, height * size.height, 2 * scale);
    context.fillStyle = markColor(mark.color, SAVED_BOX.fill);
    context.fill();
    context.setLineDash(SAVED_BOX.dash.map((length) => length * scale));
    context.lineWidth = SAVED_BOX.width * scale;
    context.strokeStyle = markColor(mark.color);
    context.stroke();
  }
  context.restore();
}

function paintPin(context: CanvasRenderingContext2D, mark: CommentMark, label: string, size: PictureSize, scale: number): void {
  const side = PIN_SIZE * scale;
  const place = pinPlace(mark, { width: side / size.width, height: side / size.height });
  context.save();
  context.translate(place.x * size.width, place.y * size.height);
  context.scale(scale, scale);
  const pin = new Path2D(PIN_PATH);
  context.shadowColor = "rgba(0, 0, 0, 0.2)";
  context.shadowBlur = 3;
  context.shadowOffsetY = 2;
  context.lineJoin = "round";
  context.lineWidth = 3;
  context.strokeStyle = "#ffffff";
  context.stroke(pin);
  context.shadowColor = "transparent";
  context.fillStyle = markColor(mark.color);
  context.fill(pin);
  context.fillStyle = "#ffffff";
  context.font = "600 12px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, PIN_LABEL_AT.x, PIN_LABEL_AT.y);
  context.restore();
}

/** The picture with the marks drawn on it: a PNG, or a JPEG when the PNG would be too big to attach. */
export async function markedUpPicture(picture: Blob, marks: readonly Mark[]): Promise<Blob> {
  const bitmap = await createImageBitmap(picture);
  try {
    const size = markedUpSize(bitmap);
    const scale = markupScale(size);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This window cannot draw pictures");
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    for (const mark of marks) paintMark(context, mark, size, scale);
    commentMarks(marks).forEach((mark, index) => paintPin(context, mark, String(index + 1), size, scale));
    const encode = (type: string, quality?: number) => new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The picture could not be saved")), type, quality));
    const png = await encode("image/png");
    return png.size <= IMAGE_MAX_BYTES ? png : await encode("image/jpeg", 0.9);
  } finally {
    bitmap.close();
  }
}

export function markedUpName(name: string, type: string): string {
  const dot = name.lastIndexOf(".");
  return `${(dot > 0 ? name.slice(0, dot) : name) || "picture"}-marked-up.${type === "image/jpeg" ? "jpg" : "png"}`;
}
