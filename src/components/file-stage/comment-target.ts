import type { StageTarget } from "./stage-context";
import { detectObject } from "@/lib/detect-object";
import type { FileSpot } from "@/lib/file-quote";
import { t } from "@/lib/i18n";
import { playTime } from "@/lib/play-time";

/** A document the open file is drawn in: the window's own, or a frame's inside it. */
export interface Surface {
  root: HTMLElement;
  origin?: () => { left: number; top: number };
}

export interface Point { x: number; y: number }
export interface Area { left: number; top: number; width: number; height: number }

/** What a click can be about, the innermost first. */
const BLOCKS = "img, video, [data-comment-block], .textLayer > span, td, th, li, p, h1, h2, h3, h4, h5, h6, blockquote, pre, figure";
/** What keeps working as usual while commenting. */
const CONTROLS = "button, input, textarea, select, [role=tab], [role=slider], [data-stage-chrome]";
const TEXT_MAX = 2000;
const PICTURE_SAMPLE_PX = 320;

const NOTHING = () => {};

export const isControl = (target: EventTarget | null) => (target as Partial<Element> | null)?.closest?.(CONTROLS) != null;

function shift(rect: DOMRect, origin?: { left: number; top: number }): DOMRect {
  return origin ? new DOMRect(rect.x + origin.left, rect.y + origin.top, rect.width, rect.height) : rect;
}

/** One box per line of text, joining the pieces a line is drawn in. */
export function lineRects(range: Range, origin?: { left: number; top: number }): DOMRect[] {
  const lines: DOMRect[] = [];
  for (const rect of range.getClientRects()) {
    if (!rect.width || !rect.height) continue;
    const line = lines.at(-1);
    if (line && Math.abs(line.top - rect.top) < rect.height / 2) {
      const left = Math.min(line.left, rect.left), top = Math.min(line.top, rect.top);
      lines[lines.length - 1] = new DOMRect(left, top, Math.max(line.right, rect.right) - left, Math.max(line.bottom, rect.bottom) - top);
    } else lines.push(rect);
  }
  return lines.map((rect) => shift(rect, origin));
}

const elementOf = (node: Node) => node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
const pageOf = (node: Node) => Number(elementOf(node)?.closest<HTMLElement>("[data-page]")?.dataset.page ?? 0);

/** 1-based line of a position inside `code`, whose text is the file's. */
function lineAt(code: Node, node: Node, offset: number): number {
  const before = document.createRange();
  before.setStart(code, 0);
  before.setEnd(node, offset);
  return before.toString().split("\n").length;
}

export function linesPlace(range: Range): string | undefined {
  const code = elementOf(range.commonAncestorContainer)?.closest("[data-lines]");
  if (!code) return undefined;
  const first = lineAt(code, range.startContainer, range.startOffset);
  const last = lineAt(code, range.endContainer, range.endOffset);
  return last > first ? t("stage.place.lines", { first, last }) : t("stage.place.line", { line: first });
}

export function pagesPlace(range: Range): string | undefined {
  const first = pageOf(range.startContainer), last = pageOf(range.endContainer);
  if (!first) return undefined;
  return last > first ? t("stage.place.pages", { first, last }) : t("stage.place.page", { page: first });
}

export const rangePlace = (range: Range) => linesPlace(range) ?? pagesPlace(range);

export function rangeSpot(range: Range): FileSpot {
  const code = elementOf(range.commonAncestorContainer)?.closest("[data-lines]");
  if (code) return { line: lineAt(code, range.startContainer, range.startOffset) };
  return pageSpot(range.startContainer);
}

const pageSpot = (node: Node): FileSpot => {
  const page = pageOf(node);
  return page ? { page } : {};
};

function caretAt(root: HTMLElement, { x, y }: Point): Range | null {
  const caret = root.ownerDocument.caretPositionFromPoint?.(x, y);
  if (!caret || caret.offsetNode.nodeType !== Node.TEXT_NODE || !root.contains(caret.offsetNode)) return null;
  const range = root.ownerDocument.createRange();
  range.setStart(caret.offsetNode, caret.offset);
  return range;
}

/** The pointer is over text a drag would select, not beside it. */
export function overText(surface: Surface, point: Point): boolean {
  const caret = caretAt(surface.root, point);
  if (!caret) return false;
  const text = caret.startContainer as Text;
  const around = caret.cloneRange();
  around.setStart(text, Math.max(0, caret.startOffset - 1));
  around.setEnd(text, Math.min(text.length, caret.startOffset + 1));
  return [...around.getClientRects()].some((rect) => point.x >= rect.left - 2 && point.x <= rect.right + 2 && point.y >= rect.top && point.y <= rect.bottom);
}

function rangeTarget(surface: Surface, range: Range): StageTarget {
  return { text: range.toString().slice(0, TEXT_MAX), place: rangePlace(range), rects: () => lineRects(range, surface.origin?.()), lines: true, spot: rangeSpot(range), clear: NOTHING };
}

/** The whole line of code under the pointer. */
function lineTarget(surface: Surface, code: Element, point: Point): StageTarget | null {
  const caret = caretAt(surface.root, point);
  const range = caret && lineRange(code, lineAt(code, caret.startContainer, caret.startOffset));
  return range && rangeTarget(surface, range);
}

/** One 1-based line of `code`, whose text is the file's. */
export function lineRange(code: Element, line: number): Range | null {
  const texts = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let number = 1, started = line === 1;
  if (started) range.setStart(code, 0);
  for (let node = texts.nextNode() as Text | null; node; node = texts.nextNode() as Text | null) {
    for (let at = node.data.indexOf("\n"); at >= 0; at = node.data.indexOf("\n", at + 1)) {
      if (started) { range.setEnd(node, at); return range; }
      number += 1;
      if (number === line) { range.setStart(node, at + 1); started = true; }
    }
  }
  if (!started) return null;
  range.setEnd(code, code.childNodes.length);
  return range;
}

const mediaTime = (element: Element): string | null => {
  const media = element.matches("video") ? element as HTMLVideoElement : element.querySelector("audio");
  return media && t("stage.place.time", { time: playTime(media.currentTime) });
};

function blockPlace(element: HTMLElement): string | undefined {
  if (element.dataset.commentPlace) return element.dataset.commentPlace;
  const page = pageOf(element);
  if (page) return t("stage.place.page", { page });
  if (element.matches("img")) return t("stage.place.image");
  return mediaTime(element) ?? undefined;
}

export function blockTarget(surface: Surface, element: HTMLElement): StageTarget {
  const spoken = element.matches("img, video") || element.querySelector("audio") !== null;
  return {
    text: spoken ? "" : (element.innerText ?? element.textContent ?? "").trim().slice(0, TEXT_MAX),
    place: blockPlace(element),
    rects: () => [shift(element.getBoundingClientRect(), surface.origin?.())],
    spot: pageSpot(element),
    clear: NOTHING,
  };
}

/** Everything the arrow keys can step through. */
export function blocksIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(BLOCKS)].filter((block) =>
    !isControl(block) && !block.querySelector(BLOCKS) && block.getClientRects().length > 0 && (block.matches("img, video") || block.textContent?.trim()));
}

function within(area: Area, frame: DOMRect): Area {
  const left = Math.max(area.left, frame.left), top = Math.max(area.top, frame.top);
  return {
    left, top,
    width: Math.max(0, Math.min(area.left + area.width, frame.right) - left),
    height: Math.max(0, Math.min(area.top + area.height, frame.bottom) - top),
  };
}

function areaPlace(area: Area, frame: DOMRect, picture: HTMLImageElement | null): string {
  const x = (area.left - frame.left) / frame.width, y = (area.top - frame.top) / frame.height;
  const width = area.width / frame.width, height = area.height / frame.height;
  const spot = area.width < 1 && area.height < 1;
  if (picture?.naturalWidth) {
    const across = picture.naturalWidth, down = picture.naturalHeight;
    const at = { x: Math.round(x * across), y: Math.round(y * down) };
    return spot ? t("stage.place.pixel", at) : t("stage.place.pixels", { ...at, width: Math.round(width * across), height: Math.round(height * down) });
  }
  const percent = (value: number) => Math.round(value * 100);
  const at = { x: percent(x), y: percent(y) };
  return spot ? t("stage.place.spot", at) : t("stage.place.area", { ...at, width: percent(width), height: percent(height) });
}

/** The text drawn inside an area, in reading order. */
function textUnder(root: HTMLElement, area: Area): string {
  const inside = blocksIn(root).filter((block) => {
    const rect = block.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    return x >= area.left && x <= area.left + area.width && y >= area.top && y <= area.top + area.height;
  });
  return inside.map((block) => block.textContent?.trim()).filter(Boolean).join("\n").slice(0, TEXT_MAX);
}

/** The part of `ground` an area covers now, given as fractions of its size. */
export function areaRect(ground: Element, area: NonNullable<FileSpot["area"]>): DOMRect {
  const now = ground.getBoundingClientRect();
  return new DOMRect(now.left + area.x * now.width, now.top + area.y * now.height, area.width * now.width, area.height * now.height);
}

/** A free rectangle, or a spot when it has no size, named by where it is in the picture, page or view it falls on. */
export function areaTarget(surface: Surface, drawn: Area): StageTarget {
  const { root } = surface;
  const center = { x: drawn.left + drawn.width / 2, y: drawn.top + drawn.height / 2 };
  const under = root.ownerDocument.elementsFromPoint(center.x, center.y).filter((element) => root.contains(element));
  const picture = under.find((element): element is HTMLImageElement => element.matches("img")) ?? null;
  const ground = picture ?? under.find((element) => element.matches("[data-page], video, [data-stage-ground]")) ?? root;
  const frame = ground.getBoundingClientRect();
  const area = within(drawn, frame);
  const page = pageOf(ground);
  const where = [page ? t("stage.place.page", { page }) : mediaTime(ground), areaPlace(area, frame, picture)].filter(Boolean).join(", ");
  const share = { x: (area.left - frame.left) / frame.width, y: (area.top - frame.top) / frame.height, width: area.width / frame.width, height: area.height / frame.height };
  return {
    text: picture ? "" : textUnder(root, area),
    place: where,
    rects: () => [shift(areaRect(ground, share), surface.origin?.())],
    spot: { ...pageSpot(ground), area: share },
    clear: NOTHING,
  };
}

/** The thing of one colour under a click on a picture, when there is one that stands out. */
function objectTarget(surface: Surface, picture: HTMLImageElement, point: Point): StageTarget | null {
  const frame = picture.getBoundingClientRect();
  if (!picture.naturalWidth || !frame.width) return null;
  const scale = Math.min(1, PICTURE_SAMPLE_PX / Math.max(picture.naturalWidth, picture.naturalHeight));
  const width = Math.max(1, Math.round(picture.naturalWidth * scale)), height = Math.max(1, Math.round(picture.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(picture, 0, 0, width, height);
  const x = Math.floor((point.x - frame.left) / frame.width * width), y = Math.floor((point.y - frame.top) / frame.height * height);
  const found = detectObject(context.getImageData(0, 0, width, height), { x, y });
  if (!found) return null;
  const across = frame.width / width, down = frame.height / height;
  return areaTarget(surface, { left: frame.left + found.left * across, top: frame.top + found.top * down, width: found.width * across, height: found.height * down });
}

/** What a click is about: the line, cell, paragraph or thing under it, or else the spot itself. */
export function pointTarget(surface: Surface, target: Element, point: Point): StageTarget {
  const code = target.closest("[data-lines]");
  const line = code && surface.root.contains(code) ? lineTarget(surface, code, point) : null;
  if (line) return line;
  const block = target.closest<HTMLElement>(BLOCKS);
  const spot = () => areaTarget(surface, { left: point.x, top: point.y, width: 0, height: 0 });
  if (!block || !surface.root.contains(block)) return spot();
  if (block instanceof HTMLImageElement) return objectTarget(surface, block, point) ?? spot();
  if (block.matches("video")) return spot();
  return block.textContent?.trim() ? blockTarget(surface, block) : spot();
}
