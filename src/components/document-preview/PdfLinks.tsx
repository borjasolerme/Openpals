import { useEffect, useMemo, useState, type MouseEvent } from "react";
import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

import { openExternalLink } from "@/lib/app-links";
import { t } from "@/lib/i18n";

/** The parts of a pdf.js link annotation read here. `dest` is a name in the document or an explicit destination. */
export interface PdfAnnotation { id?: string; subtype?: string; rect?: number[]; url?: string; dest?: string | unknown[] | null }
export type PdfLink = { id: string; rect: number[] } & ({ url: string } | { dest: string | unknown[] });

/** Security: a PDF is untrusted, so only these ever reach the app that opens links. */
const OPENED = new Set(["http:", "https:", "mailto:"]);

function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return OPENED.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export function pdfLinks(annotations: readonly PdfAnnotation[]): PdfLink[] {
  return annotations.flatMap(({ id, subtype, rect, url, dest }, index): PdfLink[] => {
    if (subtype !== "Link" || rect?.length !== 4) return [];
    const place = { id: id ?? String(index), rect };
    const safe = url ? safeUrl(url) : null;
    if (safe) return [{ ...place, url: safe }];
    return !url && dest?.length ? [{ ...place, dest }] : [];
  });
}

/** The 1-based page a link inside the document goes to. */
export async function destinationPage(document: Pick<PDFDocumentProxy, "getDestination" | "getPageIndex">, dest: string | unknown[]): Promise<number | null> {
  const [target] = (typeof dest === "string" ? await document.getDestination(dest) : dest) ?? [];
  if (typeof target === "number") return target + 1;
  return target && typeof target === "object" ? await document.getPageIndex(target as Parameters<PDFDocumentProxy["getPageIndex"]>[0]) + 1 : null;
}

/** The page's links, over its text. */
export function PdfLinks({ document, page, viewport, onPage }: { document: PDFDocumentProxy; page: PDFPageProxy; viewport: PageViewport; onPage: (page: number) => void }) {
  const [links, setLinks] = useState<PdfLink[]>([]);
  useEffect(() => {
    let live = true;
    page.getAnnotations({ intent: "display" }).then((annotations) => { if (live) setLinks(pdfLinks(annotations as PdfAnnotation[])); }, () => {});
    return () => { live = false; };
  }, [page]);
  const placed = useMemo(() => links.map((link) => {
    const [left, bottom, right, top] = link.rect as [number, number, number, number];
    const [x1, y1] = viewport.convertToViewportPoint(left, bottom) as [number, number];
    const [x2, y2] = viewport.convertToViewportPoint(right, top) as [number, number];
    return { link, style: { left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) } };
  }), [links, viewport]);
  const open = (event: MouseEvent, link: PdfLink) => {
    event.preventDefault();
    if ("url" in link) void openExternalLink(link.url);
    else void destinationPage(document, link.dest).then((number) => { if (number) onPage(number); }, () => {});
  };
  return placed.map(({ link, style }) => {
    const label = "url" in link ? link.url : t("document.goToPage");
    return <a key={link.id} href={"url" in link ? link.url : "#"} rel="noopener noreferrer" draggable={false} aria-label={label} title={label} style={style} onClick={(event) => open(event, link)}
      className="pdf-link absolute z-[1] rounded-xs hover:bg-accent/15 focus-visible:outline-2 focus-visible:outline-focus" />;
  });
}
