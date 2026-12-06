/** pdf.js's 100%: a PDF point is 1/72 inch and a CSS pixel 1/96. */
export const PDF_CSS_UNITS = 96 / 72;
/** Security: the PDF is untrusted. Its JavaScript and XFA forms are never run (the scripting sandbox is not shipped),
 * nothing is fetched but the app's own copies of pdf.js's fonts, CMaps and decoders under `files`, and the bytes are
 * copied because pdf.js takes ownership of the buffer it is given. */
export function pdfDocumentOptions(bytes: Uint8Array, files: string) {
  return {
    data: bytes.slice(),
    enableXfa: false,
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    disableWorkerRendering: true,
    useSystemFonts: true,
    cMapUrl: `${files}cmaps/`,
    standardFontDataUrl: `${files}standard_fonts/`,
    wasmUrl: `${files}wasm/`,
  };
}

/** A page's text as its text layer holds it: the items in order, one line break where a line ends. */
export function pdfPageText(items: readonly object[]): string {
  let text = "";
  let breakDue = false;
  for (const item of items as readonly { str?: string; hasEOL?: boolean }[]) {
    if (item.str) {
      if (breakDue && text) text += "\n";
      breakDue = false;
      text += item.str;
    }
    if (item.hasEOL) breakDue = true;
  }
  return text;
}
