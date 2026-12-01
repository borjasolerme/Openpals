import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, MoveHorizontal, ZoomIn, ZoomOut } from "lucide-react";
import { getDocument, GlobalWorkerOptions, TextLayer, version, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";

import { DocumentLoading, DocumentNotice, DocumentToolbar, type DocumentViewerProps } from "./DocumentFilePreview";
import { PDF_MAX_PAGES } from "@/lib/document-preview";
import { PDF_CSS_UNITS, PDF_ZOOM_STEPS, pdfDocumentOptions, pdfZoomStep } from "@/lib/pdf-document";
import { t } from "@/lib/i18n";
import "./pdf-preview.css";

const MAX_CANVAS_PIXELS = 4096 * 4096;
const PAGE_GAP = 12;
const MIN_SCALE = PDF_ZOOM_STEPS[0]! * PDF_CSS_UNITS;
const MAX_SCALE = PDF_ZOOM_STEPS.at(-1)! * PDF_CSS_UNITS;

let worker: Worker | null = null;

/** One pdf.js worker for the session, shared by every document it opens. */
function connectPdfWorker() {
  worker ??= new PdfWorker();
  GlobalWorkerOptions.workerPort = worker;
}

/** Vite serves pdf.js's own files from node_modules in development and a build copies them under assets/. */
function pdfjsFiles(): string {
  return new URL(import.meta.env.DEV ? "/node_modules/pdfjs-dist/" : `/assets/pdfjs-${version}/`, document.baseURI).href;
}

interface PageSize { width: number; height: number }

export default function PdfPreview({ bytes, name, actions, onProblem }: DocumentViewerProps) {
  const [pdf, setPdf] = useState<{ document: PDFDocumentProxy; firstPage: PageSize } | null>(null);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const scroller = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    connectPdfWorker();
    const task = getDocument(pdfDocumentOptions(bytes, pdfjsFiles()));
    let live = true;
    task.promise.then(async (opened) => {
      const viewport = (await opened.getPage(1)).getViewport({ scale: 1 });
      if (live) setPdf({ document: opened, firstPage: { width: viewport.width, height: viewport.height } });
    }).catch((reason: unknown) => {
      if (live) onProblem((reason as { name?: string } | null)?.name === "PasswordException" ? "password" : "format");
    });
    return () => {
      live = false;
      void task.destroy();
    };
  }, [bytes, onProblem]);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    setRoot(element);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [pdf]);

  const fitScale = pdf && width ? Math.max(0.25, (width - 2 * PAGE_GAP) / pdf.firstPage.width) : PDF_CSS_UNITS;
  const scale = zoom === "fit" ? fitScale : zoom;
  const pages = pdf ? Math.min(pdf.document.numPages, PDF_MAX_PAGES) : 0;

  const onScroll = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const line = element.scrollTop + element.clientHeight / 3;
    const children = element.querySelectorAll<HTMLElement>("[data-page]");
    let low = 0, high = children.length - 1, found = 0;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (children[middle]!.offsetTop <= line) { found = middle; low = middle + 1; } else high = middle - 1;
    }
    setCurrent(found + 1);
    setPageInput(String(found + 1));
  }, []);

  const goTo = (page: number) => {
    const target = Math.min(Math.max(1, Math.round(page)), pages);
    scroller.current?.querySelector(`[data-page="${target}"]`)?.scrollIntoView({ block: "start" });
    setCurrent(target);
    setPageInput(String(target));
  };

  if (!pdf) return <DocumentLoading />;
  const percent = Math.round((scale / PDF_CSS_UNITS) * 100);
  return <div className="flex flex-col gap-2">
    <DocumentToolbar actions={<>
      <button type="button" className="table-action" aria-label={t("document.zoomOut")} title={t("document.zoomOut")} disabled={scale <= MIN_SCALE + 0.001} onClick={() => setZoom(pdfZoomStep(scale, -1))}><ZoomOut size={14} /></button>
      <span className="min-w-12 text-center text-sm tabular-nums text-ink-secondary" aria-live="polite">{percent}%</span>
      <button type="button" className="table-action" aria-label={t("document.zoomIn")} title={t("document.zoomIn")} disabled={scale >= MAX_SCALE - 0.001} onClick={() => setZoom(pdfZoomStep(scale, 1))}><ZoomIn size={14} /></button>
      <button type="button" className="table-action" aria-label={t("document.fitWidth")} title={t("document.fitWidth")} aria-pressed={zoom === "fit"} onClick={() => setZoom("fit")}><MoveHorizontal size={14} /></button>
      {actions}
    </>}>
      <button type="button" className="table-action" aria-label={t("document.previousPage")} title={t("document.previousPage")} disabled={current <= 1} onClick={() => goTo(current - 1)}><ChevronUp size={14} /></button>
      <button type="button" className="table-action" aria-label={t("document.nextPage")} title={t("document.nextPage")} disabled={current >= pages} onClick={() => goTo(current + 1)}><ChevronDown size={14} /></button>
      <form className="flex items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); const page = Number(pageInput); if (Number.isFinite(page)) goTo(page); }}>
        <input value={pageInput} inputMode="numeric" aria-label={t("document.goToPage")} onChange={(event) => setPageInput(event.target.value)}
          onBlur={() => setPageInput(String(current))}
          className="w-12 rounded-md border border-hairline bg-inset px-1.5 py-0.5 text-center tabular-nums text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent/60" />
        <span className="tabular-nums">{t("document.pageCount", { count: pdf.document.numPages.toLocaleString() })}</span>
      </form>
    </DocumentToolbar>
    {pdf.document.numPages > pages && <DocumentNotice>{t("document.pagesCut", { shown: pages.toLocaleString(), total: pdf.document.numPages.toLocaleString() })}</DocumentNotice>}
    <div ref={scroller} onScroll={onScroll} tabIndex={0} role="region" aria-label={t("document.frameTitle", { name })}
      className="h-[72dvh] overflow-auto rounded-lg border border-hairline/40 bg-inset focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">
      <div className="flex w-max min-w-full flex-col items-center" style={{ gap: PAGE_GAP, padding: PAGE_GAP }}>
        {Array.from({ length: pages }, (_, index) => <PdfPage key={index} document={pdf.document} number={index + 1} scale={scale} fallback={pdf.firstPage} root={root} />)}
      </div>
    </div>
  </div>;
}

function PdfPage({ document, number, scale, fallback, root }: { document: PDFDocumentProxy; number: number; scale: number; fallback: PageSize; root: HTMLElement | null }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = frame.current;
    if (!element || !root) return;
    const observer = new IntersectionObserver(([entry]) => setNear(Boolean(entry?.isIntersecting)), { root, rootMargin: "150% 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    if (!near || page) return;
    let live = true;
    document.getPage(number).then((loaded) => { if (live) setPage(loaded); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [near, page, document, number]);

  const viewport = useMemo(() => page?.getViewport({ scale }), [page, scale]);
  useEffect(() => {
    const target = canvas.current, layer = text.current;
    if (!near || !page || !viewport || !target || !layer) return;
    const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)));
    target.width = Math.floor(viewport.width * ratio);
    target.height = Math.floor(viewport.height * ratio);
    const render = page.render({ canvas: target, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
    layer.replaceChildren();
    const textLayer = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport });
    render.promise.then(() => setFailed(false), (reason: unknown) => {
      if ((reason as { name?: string } | null)?.name !== "RenderingCancelledException") setFailed(true);
    });
    textLayer.render().catch(() => {});
    return () => {
      render.cancel();
      textLayer.cancel();
      target.width = 0;
      target.height = 0;
      layer.replaceChildren();
    };
  }, [near, page, viewport]);

  const width = viewport?.width ?? fallback.width * scale;
  const height = viewport?.height ?? fallback.height * scale;
  const style = { width, height, "--total-scale-factor": viewport ? viewport.scale * viewport.userUnit : scale, "--scale-round-x": "1px", "--scale-round-y": "1px" } as CSSProperties;
  return <div ref={frame} data-page={number} role="group" aria-label={t("document.page", { page: number })} className="pdf-page relative shrink-0 bg-white shadow-sm" style={style}>
    {near && <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />}
    {near && <div ref={text} className="textLayer" />}
    {failed && <p role="alert" className="absolute inset-0 flex items-center justify-center bg-panel p-4 text-center text-sm text-ink-secondary">{t("document.pageFailed")}</p>}
  </div>;
}
