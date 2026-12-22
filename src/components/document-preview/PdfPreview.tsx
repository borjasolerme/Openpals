import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { getDocument, PDFWorker, TextLayer, version, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfWorkerThread from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";

import type { DocumentViewerProps } from "./DocumentFilePreview";
import { PdfLinks } from "./PdfLinks";
import { areaRect, lineRects, pagesPlace } from "../file-stage/comment-target";
import { watchSelection } from "../file-stage/selection";
import { StageLoading, StageNotice } from "../file-stage/StageParts";
import { useStage, useStageJump, useStageKeys, useStageMatches, useStageZoom } from "../file-stage/stage-context";
import { quotedRange } from "../file-stage/use-stage-text";
import { PDF_MAX_PAGES } from "@/lib/document-preview";
import type { StageJump } from "@/lib/file-stage";
import { findRanges, paintFind, revealRange } from "@/lib/find-in-dom";
import { findMatches, locateMatch } from "@/lib/find-in-text";
import { PDF_CSS_UNITS, pdfDocumentOptions, pdfPageText } from "@/lib/pdf-document";
import { t } from "@/lib/i18n";
import "./pdf-preview.css";

const MAX_CANVAS_PIXELS = 4096 * 4096;
const PAGE_GAP = 16;
const FIT = { min: 0.25, max: 4 };
/** How far down the view a page has to start to be the current one. */
const CURRENT_LINE_PX = 140;

let worker: PDFWorker | null = null;

/** One pdf.js worker for the session. A document given a worker leaves it running when it closes. */
const pdfWorker = () => worker ??= PDFWorker.create({ port: new PdfWorkerThread() });

/** Vite serves pdf.js's own files from node_modules in development and a build copies them under assets/. */
function pdfjsFiles(): string {
  return new URL(import.meta.env.DEV ? "/node_modules/pdfjs-dist/" : `/assets/pdfjs-${version}/`, document.baseURI).href;
}

interface PageSize { width: number; height: number }

export default function PdfPreview({ bytes, name, onProblem }: DocumentViewerProps) {
  const { query, match, showPages, offerComment } = useStage();
  const [pdf, setPdf] = useState<{ document: PDFDocumentProxy; firstPage: PageSize } | null>(null);
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const scrolled = useRef(0);
  const [texts, setTexts] = useState<string[] | null>(null);
  const layers = useRef(new Map<number, HTMLElement>());
  const [layersDrawn, layerChanged] = useReducer((count: number) => count + 1, 0);
  const revealed = useRef("");

  useEffect(() => {
    const task = getDocument({ ...pdfDocumentOptions(bytes, pdfjsFiles()), worker: pdfWorker() });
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

  useEffect(() => {
    if (root) return watchSelection({ document, root, place: pagesPlace, offer: offerComment });
  }, [root, offerComment]);

  const zoom = useStageZoom();
  const fit = pdf && width ? Math.min(FIT.max, Math.max(FIT.min, (width - 2 * PAGE_GAP) / pdf.firstPage.width)) : PDF_CSS_UNITS;
  const scale = fit * zoom;
  const pages = pdf ? Math.min(pdf.document.numPages, PDF_MAX_PAGES) : 0;

  useLayoutEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = scrolled.current * element.scrollHeight;
  }, [scale]);

  const onScroll = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    scrolled.current = element.scrollHeight ? element.scrollTop / element.scrollHeight : 0;
    const line = element.scrollTop + CURRENT_LINE_PX;
    const children = element.querySelectorAll<HTMLElement>("[data-page]");
    let low = 0, high = children.length - 1, found = 0;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (children[middle]!.offsetTop <= line) { found = middle; low = middle + 1; } else high = middle - 1;
    }
    setCurrent(found + 1);
  }, []);

  const goTo = useCallback((page: number) => {
    const target = Math.min(Math.max(1, Math.round(page)), pages);
    scroller.current?.querySelector(`[data-page="${target}"]`)?.scrollIntoView({ block: "start" });
    setCurrent(target);
  }, [pages]);

  const sought = useRef<StageJump | null>(null);
  useStageJump((jump) => {
    if (!root || !width) return null;
    const { page, area } = jump.spot;
    const ground = page && root.querySelector(`[data-page="${page}"]`);
    if (!ground) return { rects: () => [] };
    if (sought.current !== jump) {
      sought.current = jump;
      goTo(page);
    }
    if (area) {
      const rect = areaRect(ground, area), view = root.getBoundingClientRect();
      root.scrollBy({ top: rect.top + rect.height / 2 - (view.top + root.clientHeight / 2), behavior: "instant" });
      return { rects: () => [areaRect(ground, area)] };
    }
    const layer = layers.current.get(page);
    if (!layer) return null;
    const range = quotedRange(layer, jump.text);
    if (range) revealRange(range, root);
    return { rects: () => range ? lineRects(range) : [], lines: true };
  });

  useStageKeys((event) => {
    const step = event.key === "PageDown" || event.key === "ArrowRight" ? 1 : event.key === "PageUp" || event.key === "ArrowLeft" ? -1 : 0;
    const sideways = event.key.startsWith("Arrow") && scroller.current && scroller.current.scrollWidth > scroller.current.clientWidth;
    if (!step || sideways || event.metaKey || event.ctrlKey || event.altKey) return false;
    goTo(current + step);
    return true;
  });

  useEffect(() => {
    if (!pages) return;
    showPages({ current, total: pages, goTo });
    return () => showPages(null);
  }, [pages, current, goTo, showPages]);

  const searching = query.trim() !== "";
  const textsDue = Boolean(pdf) && searching && !texts;
  useEffect(() => {
    if (!pdf || !textsDue) return;
    let live = true;
    void (async () => {
      const read: string[] = [];
      for (let number = 1; number <= pages && live; number += 1) {
        const content = await (await pdf.document.getPage(number)).getTextContent();
        read.push(pdfPageText(content.items));
      }
      if (live) setTexts(read);
    })().catch(() => { if (live) setTexts([]); });
    return () => { live = false; };
  }, [pdf, textsDue, pages]);

  const counts = useMemo(() => (texts && searching ? texts.map((text) => findMatches(text, query).length) : []), [texts, searching, query]);
  const total = useMemo(() => counts.reduce((sum, count) => sum + count, 0), [counts]);
  useStageMatches(total);
  const located = useMemo(() => locateMatch(counts, match), [counts, match]);

  const onLayer = useCallback((number: number, layer: HTMLElement | null) => {
    if (layer) layers.current.set(number, layer);
    else layers.current.delete(number);
    layerChanged();
  }, []);

  useEffect(() => {
    const all: Range[] = [];
    let active: Range | null = null;
    if (searching) {
      for (const [number, layer] of layers.current) {
        const ranges = findRanges(layer, query);
        all.push(...ranges);
        if (located && number === located.part + 1) active = ranges[located.local] ?? null;
      }
    }
    paintFind(window, all, active);
    const key = located ? `${match}\n${query}` : "";
    if (!located || revealed.current === key) { if (!located) revealed.current = ""; return; }
    if (active && scroller.current) {
      revealed.current = key;
      revealRange(active, scroller.current);
    } else {
      scroller.current?.querySelector(`[data-page="${located.part + 1}"]`)?.scrollIntoView({ block: "start" });
    }
  }, [searching, query, match, located, layersDrawn]);
  useEffect(() => () => paintFind(window, [], null), []);

  if (!pdf) return <StageLoading label={t("document.loading")} />;
  return <div ref={scroller} onScroll={onScroll} tabIndex={0} role="region" aria-label={t("document.frameTitle", { name })}
    className="stage-scroll relative min-h-0 flex-1 overflow-auto bg-panel">
    {pdf.document.numPages > pages && <StageNotice>{t("document.pagesCut", { shown: pages.toLocaleString(), total: pdf.document.numPages.toLocaleString() })}</StageNotice>}
    <div className="flex w-max min-w-full flex-col items-center" style={{ gap: PAGE_GAP, padding: PAGE_GAP }}>
      {Array.from({ length: pages }, (_, index) => <PdfPage key={index} document={pdf.document} number={index + 1} scale={scale} fallback={pdf.firstPage} root={root} onLayer={onLayer} onPage={goTo} />)}
    </div>
  </div>;
}

function PdfPage({ document, number, scale, fallback, root, onLayer, onPage }: {
  document: PDFDocumentProxy; number: number; scale: number; fallback: PageSize; root: HTMLElement | null; onLayer: (number: number, layer: HTMLElement | null) => void;
  onPage: (page: number) => void;
}) {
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
    textLayer.render().then(() => onLayer(number, layer), () => {});
    return () => {
      render.cancel();
      textLayer.cancel();
      onLayer(number, null);
      target.width = 0;
      target.height = 0;
      layer.replaceChildren();
    };
  }, [near, page, viewport, number, onLayer]);

  const width = viewport?.width ?? fallback.width * scale;
  const height = viewport?.height ?? fallback.height * scale;
  const style = { width, height, "--total-scale-factor": viewport ? viewport.scale * viewport.userUnit : scale, "--scale-round-x": "1px", "--scale-round-y": "1px" } as CSSProperties;
  return <div ref={frame} data-page={number} role="group" aria-label={t("document.page", { page: number })} className="pdf-page stage-page relative shrink-0 bg-white" style={style}>
    {near && <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />}
    {near && <div ref={text} className="textLayer" />}
    {near && page && viewport && <PdfLinks document={document} page={page} viewport={viewport} onPage={onPage} />}
    {failed && <p role="alert" className="absolute inset-0 flex items-center justify-center bg-panel p-4 text-center text-sm text-ink-secondary">{t("document.pageFailed")}</p>}
  </div>;
}
