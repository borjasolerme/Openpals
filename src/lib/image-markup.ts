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
  [37, 99, 235], [234, 88, 12], [22, 163, 74], [219, 39, 119], [124, 58, 237], [13, 148, 136],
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
  if (!gesture.dragged) return { kind: "spot", at: clampPoint(gesture.start), note: "" };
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

/** Where a comment's number sits, as fractions of the picture: on a spot it points at the spot from above right,
 * on a box it sits on the top right corner; either way it stays inside the picture. */
export function badgePlace(mark: CommentMark, badge: PictureSize): MarkupPoint {
  const corner = mark.kind === "spot" ? mark.at : { x: mark.box.x + mark.box.width, y: mark.box.y };
  const left = mark.kind === "spot" ? corner.x : corner.x - badge.width / 2;
  const top = corner.y - badge.height;
  return { x: Math.min(Math.max(left, 0), 1 - badge.width), y: Math.min(Math.max(top, 0), 1 - badge.height) };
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
export const BADGE_SIZE = 22;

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
    context.fillStyle = markColor(mark.color, 0.1);
    context.fill();
    context.setLineDash([6 * scale, 4 * scale]);
    context.lineWidth = 2 * scale;
    context.strokeStyle = markColor(mark.color);
    context.stroke();
  }
  context.restore();
}

function paintBadge(context: CanvasRenderingContext2D, mark: CommentMark, label: string, size: PictureSize, scale: number): void {
  const side = BADGE_SIZE * scale;
  const place = badgePlace(mark, { width: side / size.width, height: side / size.height });
  const left = place.x * size.width;
  const top = place.y * size.height;
  context.save();
  context.beginPath();
  context.roundRect(left, top, side, side, [side / 2, side / 2, side / 2, 2 * scale]);
  context.shadowColor = "rgba(0, 0, 0, 0.22)";
  context.shadowBlur = 2 * scale;
  context.shadowOffsetY = scale;
  context.lineWidth = 3 * scale;
  context.strokeStyle = "#ffffff";
  context.stroke();
  context.shadowColor = "transparent";
  context.fillStyle = markColor(mark.color);
  context.fill();
  context.fillStyle = "#ffffff";
  context.font = `600 ${12 * scale}px system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, left + side / 2, top + side / 2);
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
    commentMarks(marks).forEach((mark, index) => paintBadge(context, mark, String(index + 1), size, scale));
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
