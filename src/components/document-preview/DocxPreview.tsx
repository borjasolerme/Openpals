import { useEffect, useMemo, useState } from "react";

import type { DocumentViewerProps } from "./DocumentFilePreview";
import { lineRects } from "../file-stage/comment-target";
import { watchSelection } from "../file-stage/selection";
import { StageLoading, StageMessage, StageNotice } from "../file-stage/StageParts";
import { useStage, useStageJump, useStageMatches, useStageZoom } from "../file-stage/stage-context";
import { quotedRange } from "../file-stage/use-stage-text";
import { documentProblem, runDocumentWorker } from "@/lib/document-preview";
import { docxPreviewDocument, sanitizeDocxHtml, type DocxPalette } from "@/lib/docx-html";
import { findRanges, paintFind, revealRange } from "@/lib/find-in-dom";
import { t } from "@/lib/i18n";

function themeColor(token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${token})`;
  probe.hidden = true;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

function themePalette(): DocxPalette {
  return {
    background: themeColor("--color-panel"), text: themeColor("--color-ink"), muted: themeColor("--color-ink-secondary"),
    link: themeColor("--color-accent-text"), border: themeColor("--color-hairline"), fill: themeColor("--color-inset"),
    found: themeColor("--color-warning"),
  };
}

export default function DocxPreview({ bytes, name, onProblem }: DocumentViewerProps) {
  const { query, match, offerComment, joinFrame, bottomRoom } = useStage();
  const zoom = useStageZoom();
  const [html, setHtml] = useState<string | null>(null);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const [page, setPage] = useState<Document | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const worker = new Worker(new URL("../../lib/docx.worker.ts", import.meta.url), { type: "module" });
    runDocumentWorker<string>(worker, bytes, controller.signal)
      .then((converted) => { if (!controller.signal.aborted) setHtml(sanitizeDocxHtml(converted)); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) onProblem(documentProblem(reason)); });
    return () => controller.abort();
  }, [bytes, onProblem]);
  const source = useMemo(() => html === null ? null : docxPreviewDocument(html, themePalette()), [html]);

  useEffect(() => {
    if (!page?.body) return;
    page.body.style.zoom = String(zoom);
    page.documentElement.style.paddingBottom = `${bottomRoom}px`;
  }, [page, zoom, bottomRoom]);

  useEffect(() => {
    if (!page || !frame) return;
    const leave = joinFrame(frame);
    const stop = watchSelection({
      document: page, root: page.body, offer: offerComment,
      origin: () => { const rect = frame.getBoundingClientRect(); return { left: rect.left, top: rect.top }; },
    });
    return () => { leave(); stop(); };
  }, [page, frame, joinFrame, offerComment]);

  const ranges = useMemo(() => (page?.body && query.trim() ? findRanges(page.body, query) : []), [page, query]);
  useStageMatches(ranges.length);
  useEffect(() => {
    const view = page?.defaultView;
    if (!view) return;
    const active = ranges[match] ?? null;
    paintFind(view, ranges, active);
    if (active) revealRange(active, view);
  }, [page, ranges, match, zoom]);

  useStageJump(({ text }) => {
    const view = page?.defaultView;
    if (!page?.body || !view || !frame) return null;
    const range = quotedRange(page.body, text);
    if (range) revealRange(range, view);
    return { rects: () => range ? lineRects(range, frame.getBoundingClientRect()) : [], lines: true };
  });

  if (source === null) return <StageLoading label={t("document.loading")} />;
  if (!html?.trim()) return <StageMessage>{t("document.empty")}</StageMessage>;
  return <div className="stage-inset flex min-h-0 flex-1 flex-col">
    <StageNotice>{t("document.docxSimplified")}</StageNotice>
    {/* Security: no allow-scripts, so nothing in the document ever runs; allow-same-origin only lets this window read
        the selection and mark what Find matched in markup that sanitizeDocxHtml rebuilt from an allowlist. */}
    <iframe ref={setFrame} sandbox="allow-same-origin" referrerPolicy="no-referrer" srcDoc={source} title={t("document.frameTitle", { name })}
      onLoad={(event) => setPage(event.currentTarget.contentDocument)} className="min-h-0 w-full flex-1 border-0 bg-panel" />
  </div>;
}
