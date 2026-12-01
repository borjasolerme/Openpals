/** pdf.js's 100%: a PDF point is 1/72 inch and a CSS pixel 1/96. */
export const PDF_CSS_UNITS = 96 / 72;
export const PDF_ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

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

/** The next zoom step in `direction` from `scale`, clamped to the ends. */
export function pdfZoomStep(scale: number, direction: 1 | -1): number {
  const percent = scale / PDF_CSS_UNITS;
  const steps = direction > 0 ? PDF_ZOOM_STEPS : [...PDF_ZOOM_STEPS].reverse();
  const next = steps.find((step) => direction > 0 ? step > percent + 0.01 : step < percent - 0.01) ?? steps.at(-1)!;
  return next * PDF_CSS_UNITS;
}
