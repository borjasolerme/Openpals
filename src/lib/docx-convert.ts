import mammoth from "mammoth";

import { assertZipWithinLimits, DocumentPreviewError, DOCX_MAX_HTML_CHARS } from "./document-preview";

export const DOCX_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/bmp", "image/webp"]);

/** Embedded pictures become data URIs; vector and unknown formats are dropped rather than drawn. */
const embeddedRasterImages = mammoth.images.imgElement(async (image) => DOCX_IMAGE_TYPES.has(image.contentType)
  ? { src: `data:${image.contentType};base64,${await image.readAsBase64String()}` }
  : { src: "" });

/** Untrusted .docx → HTML that still needs sanitizeDocxHtml. Security: mammoth never reads a linked (external) file
 * here, and the zip's declared size is checked before it is opened. */
export async function convertDocx(bytes: Uint8Array): Promise<string> {
  assertZipWithinLimits(bytes);
  const copy = bytes.slice().buffer;
  // mammoth 1.13's Node entry reads `buffer` and its browser entry `arrayBuffer`.
  const input = Object.assign({ arrayBuffer: copy }, { buffer: copy });
  let html: string;
  try {
    html = (await mammoth.convertToHtml(input, { externalFileAccess: false, convertImage: embeddedRasterImages, idPrefix: "docx-" })).value;
  } catch {
    throw new DocumentPreviewError("format");
  }
  if (html.length > DOCX_MAX_HTML_CHARS) throw new DocumentPreviewError("size");
  return html;
}
