import { useEffect, useMemo, useState } from "react";

import { DocumentLoading, DocumentToolbar, type DocumentViewerProps } from "./DocumentFilePreview";
import { documentProblem, runDocumentWorker } from "@/lib/document-preview";
import { docxPreviewDocument, sanitizeDocxHtml, type DocxPalette } from "@/lib/docx-html";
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
  };
}

export default function DocxPreview({ bytes, name, actions, onProblem }: DocumentViewerProps) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const worker = new Worker(new URL("../../lib/docx.worker.ts", import.meta.url), { type: "module" });
    runDocumentWorker<string>(worker, bytes, controller.signal)
      .then((converted) => { if (!controller.signal.aborted) setHtml(sanitizeDocxHtml(converted)); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) onProblem(documentProblem(reason)); });
    return () => controller.abort();
  }, [bytes, onProblem]);
  const source = useMemo(() => html === null ? null : docxPreviewDocument(html, themePalette()), [html]);
  if (source === null) return <DocumentLoading />;
  return <div className="flex flex-col gap-2">
    <DocumentToolbar actions={actions}>{t("document.docxSimplified")}</DocumentToolbar>
    {html?.trim()
      ? <iframe sandbox="" referrerPolicy="no-referrer" srcDoc={source} title={t("document.frameTitle", { name })} className="h-[72dvh] w-full rounded-lg border border-hairline/40 bg-panel" />
      : <p className="p-8 text-center text-lg text-ink-secondary">{t("document.empty")}</p>}
  </div>;
}
