import { citationAttachment, type CitationAttachment } from "./citations";

export const FILE_QUOTE_MAX_CHARS = 1200;

/** A selection as it is quoted: no trailing spaces, no runs of blank lines, cut at `max` characters with an ellipsis. */
export function trimQuote(text: string, max = FILE_QUOTE_MAX_CHARS): string {
  const tidy = text.replace(/[^\S\n]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  if (tidy.length <= max) return tidy;
  let end = max;
  const before = tidy.charCodeAt(end - 1);
  if (before >= 0xd800 && before <= 0xdbff) end -= 1;
  return `${tidy.slice(0, end).trimEnd()}…`;
}

/** What the composer quotes for a part of a file: the file, where in it, then the text, if that part has any. */
export function fileQuote({ name, place, text }: { name: string; place?: string; text: string }): string {
  const where = place ? `${name}, ${place}` : name;
  const quoted = trimQuote(text);
  return quoted ? `${where}:\n${quoted}` : where;
}

/** Spreadsheet letters for a 0-based column: A to Z, then AA. */
export function columnLetter(index: number): string {
  let letters = "";
  for (let rest = index; rest >= 0; rest = Math.floor(rest / 26) - 1) letters = String.fromCharCode(65 + (rest % 26)) + letters;
  return letters;
}

export interface CellPoint { row: number; column: number }
export interface CellBox { top: number; bottom: number; left: number; right: number }

export function cellBox(anchor: CellPoint, focus: CellPoint): CellBox {
  return {
    top: Math.min(anchor.row, focus.row), bottom: Math.max(anchor.row, focus.row),
    left: Math.min(anchor.column, focus.column), right: Math.max(anchor.column, focus.column),
  };
}

export interface GridAddresses { letters: readonly string[]; rowNumbers: readonly number[] }

/** "B7" for one cell, "B7:C9" for a block. */
export function cellRangeLabel(box: CellBox, grid: GridAddresses): string {
  const first = `${grid.letters[box.left]}${grid.rowNumbers[box.top]}`;
  const last = `${grid.letters[box.right]}${grid.rowNumbers[box.bottom]}`;
  return first === last ? first : `${first}:${last}`;
}

/** The cells of a block as text: a tab between cells, a line per row. */
export function cellRangeText(box: CellBox, rows: readonly (readonly string[])[]): string {
  const lines: string[] = [];
  for (let row = box.top; row <= box.bottom; row += 1) lines.push((rows[row] ?? []).slice(box.left, box.right + 1).join("\t"));
  return lines.join("\n");
}

export interface QuoteTarget { ownerType: "bot" | "group"; ownerId: string; threadId: string; messageId: string }

/** Where in a file a comment is, as the file's viewer finds it again. */
export interface FileSpot {
  page?: number;
  line?: number;
  cells?: { sheet?: string; anchor: CellPoint; focus: CellPoint };
  /** A part of the picture, or of the page, as fractions of its width and height. */
  area?: { x: number; y: number; width: number; height: number };
}

export interface QuotedFile { path: string; name: string; place?: string; spot: FileSpot }

export type FileComment = CitationAttachment & { comment: string; file: QuotedFile };

/** A file selection as the composer's quote chip, tied to the message that carries the file. */
export function fileCitation(target: QuoteTarget, quote: string, file?: QuotedFile): CitationAttachment {
  const citation = citationAttachment(target, { text: quote, start: 0, end: quote.length, prefix: "", suffix: "" });
  return file ? Object.assign(citation, { file }) : citation;
}

export function isFileComment(attachment: { kind: string; comment?: string; file?: Partial<QuotedFile> }): attachment is FileComment {
  return attachment.kind === "citation" && Boolean(attachment.comment) && typeof attachment.file?.path === "string" && typeof attachment.file.name === "string"
    && typeof attachment.file.spot === "object" && attachment.file.spot !== null;
}

/** The text a comment is about, without the file and place its quote starts with. */
export function commentedText({ quote }: Pick<FileComment, "quote">): string {
  const start = quote.indexOf(":\n");
  return start < 0 ? "" : quote.slice(start + 2);
}
