import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Image as ImageIcon, Maximize2, WrapText, X } from "lucide-react";
import { canCopyImage, copyPng } from "@/lib/copy-image";
import { useCopyFeedback } from "@/lib/copy-text";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { saveBlob } from "@/lib/save-blob";
import { svgSize, svgToPng } from "@/lib/svg-png";
import { CODE_FRAME, CodePlate, codeHash } from "./CodeBlock";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { ZoomStage } from "./ZoomStage";

const mermaidCache = new Map<string, string>();
const MERMAID_CACHE_MAX = 50;
// mermaid.render() needs an id no earlier call used, failed calls included (they can leave an orphan element).
let mermaidRenderId = 0;
const mermaidKey = (scheme: "dark" | "light", code: string) => `${scheme}:${codeHash(code)}`;
const MERMAID_FONT = '"Inter", -apple-system, BlinkMacSystemFont, "SF UI Text", "Segoe UI", system-ui, sans-serif';
const ERROR_MAX_CHARS = 300;
const PNG_NAME = "mermaid-diagram.png";
const STAGE_MAX_GROWTH = 2;

function mermaidScheme(element: HTMLElement | null): "dark" | "light" {
  if (!element || typeof window === "undefined" || typeof window.getComputedStyle !== "function") return "dark";
  try {
    return window.getComputedStyle(element).getPropertyValue("--code-color-scheme").trim() === "light"
      ? "light"
      : "dark";
  } catch {
    return "dark";
  }
}

const copyDiagramImage = (svg: string) => copyPng(svgToPng(svg));

function DiagramStage({ svg, onClose, onDownload }: { svg: string; onClose: () => void; onDownload: () => void }) {
  const markup = useMemo(() => ({ __html: svg }), [svg]);
  const { width, height } = svgSize(svg);
  return (
    <ZoomStage label={t("code.mermaid")} onClose={onClose} download={{ label: t("code.downloadPng"), save: onDownload }}>
      <div dir="ltr" className="[&>svg]:!size-full [&>svg]:!max-w-none" dangerouslySetInnerHTML={markup}
        style={{ aspectRatio: width / height, width: `min(100cqw - 48px, (100cqh - 48px) * ${width / height}, ${width * STAGE_MAX_GROWTH}px)` }} />
    </ZoomStage>
  );
}

/** Security: the only HTML injected is the SVG mermaid.render() returns under securityLevel "strict". */
export function MermaidDiagram({ code }: { code: string }) {
  const frame = useRef<HTMLDivElement | null>(null);
  const [skinEpoch, setSkinEpoch] = useState(0);
  const [svg, setSvg] = useState<string | null>(() =>
    mermaidCache.get(mermaidKey(mermaidScheme(typeof document === "undefined" ? null : document.documentElement), code)) ?? null);
  const markup = useMemo(() => (svg ? { __html: svg } : null), [svg]);
  const [error, setError] = useState<string | null>(null);
  const [pngFailed, setPngFailed] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { state: copied, copy } = useCopyFeedback(code);
  const { state: imageCopied, copy: copyPicture } = useCopyFeedback(svg ?? "", copyDiagramImage);
  const simple = !useAdvancedMode();

  useEffect(() => {
    if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
    const observer = new MutationObserver(() => setSkinEpoch((epoch) => epoch + 1));
    observer.observe(document.documentElement, { subtree: true, attributeFilter: ["data-skin"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const scheme = mermaidScheme(frame.current);
    const key = mermaidKey(scheme, code);
    const cached = mermaidCache.get(key);
    if (cached) {
      setSvg(cached);
      setError(null);
      return;
    }
    let alive = true;
    import("mermaid")
      .then((module) => {
        mermaidRenderId += 1;
        module.default.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          suppressErrorRendering: true,
          theme: scheme === "light" ? "default" : "dark",
          fontFamily: MERMAID_FONT,
        });
        return module.default.render(`openpals-mermaid-${mermaidRenderId}`, code);
      })
      .then((out) => {
        if (!alive) return;
        if (mermaidCache.size >= MERMAID_CACHE_MAX) {
          const first = mermaidCache.keys().next().value;
          if (first) mermaidCache.delete(first);
        }
        mermaidCache.set(key, out.svg);
        setSvg(out.svg);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!alive) return;
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(message.length > ERROR_MAX_CHARS ? `${message.slice(0, ERROR_MAX_CHARS)}…` : message);
      });
    return () => {
      alive = false;
    };
  }, [code, skinEpoch]);

  const download = () => {
    if (!svg) return;
    setPngFailed(false);
    svgToPng(svg).then((png) => saveBlob(png, PNG_NAME)).catch(() => setPngFailed(true));
  };
  const sourceLabel = t(showSource ? "code.hideSource" : "code.showSource");
  const toggleSource = () => setShowSource((shown) => !shown);
  const open = () => setExpanded(true);
  const copyLabel = copied === "copied" ? t("code.copiedTitle") : copied === "failed" ? t("common.copyFailed") : t("code.copySource");
  const imageLabel = imageCopied === "copied" ? t("attach.imageCopied") : imageCopied === "failed" ? t("attach.copyImageFailed") : t("attach.copyImage");

  const diagram = <>
    {error && <p role="alert" className="px-3 pt-2 text-sm text-danger">{t("code.diagramFailed", { error })}</p>}
    {pngFailed && <p role="alert" className="px-3 pt-2 text-sm text-danger">{t("code.pngFailed")}</p>}
    {markup && (
      <div className="relative">
        <div className="overflow-x-auto p-3 [&_svg]:!max-w-full" dangerouslySetInnerHTML={markup} />
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={open} className="absolute inset-0 cursor-zoom-in" />
      </div>
    )}
    {(showSource || !svg || error) && (
      <pre className={cn("overflow-x-auto text-base", simple ? "px-3 py-2 leading-5 text-ink-secondary" : "p-3 leading-relaxed text-ink")}>{code}</pre>
    )}
    {imageCopied !== "idle" && <span role="status" className="sr-only">{imageLabel}</span>}
    {expanded && svg && <DiagramStage svg={svg} onClose={() => setExpanded(false)} onDownload={download} />}
  </>;
  if (simple) {
    return (
      <div ref={frame} dir="ltr" className={CODE_FRAME}>
        <CodePlate copied={copied} onCopy={copy} copyLabel={t("code.copySource")} expand={svg ? { label: t("code.expandDiagram"), open } : undefined} items={[
          ...(svg && canCopyImage() ? [{ key: "image", label: imageLabel, icon: <ImageIcon size={14} aria-hidden="true" />, onSelect: copyPicture }] : []),
          ...(svg ? [{ key: "png", label: t("code.downloadPng"), icon: <Download size={14} aria-hidden="true" />, onSelect: download }] : []),
          { key: "source", label: sourceLabel, icon: <WrapText size={14} aria-hidden="true" />, active: showSource, onSelect: toggleSource },
          { key: "about", label: t("code.mermaid"), disabled: true, separatorBefore: true, onSelect: () => {} },
        ]} />
        {diagram}
      </div>
    );
  }
  return (
    <div ref={frame} dir="ltr" className="my-2 overflow-hidden rounded-lg border border-hairline/40 bg-inset">
      <div className="flex items-center justify-between gap-2 border-b border-hairline/30 bg-raised/30 px-3 py-1.5 text-sm">
        <span title={t("code.mermaid")} className="min-w-0 truncate rounded border border-hairline/40 bg-raised px-1.5 py-0.5 text-xs font-medium tracking-wide text-ink select-none">
          {t("code.mermaid")}
        </span>
        <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
          <Chip size="sm" selected={showSource} onClick={toggleSource} title={sourceLabel} aria-label={sourceLabel}>
            <WrapText size={12} aria-hidden="true" />
            <span className="hidden sm:inline">{sourceLabel}</span>
          </Chip>
          <Button variant="ghost" size="sm" onClick={copy} title={copyLabel} aria-label={copyLabel}>
            {copied === "failed" ? <X size={12} className="text-danger" aria-hidden="true" />
              : copied === "copied" ? <Check size={12} className="text-success" aria-hidden="true" />
                : <Copy size={12} aria-hidden="true" />}
          </Button>
          {svg && (
            <Button variant="ghost" size="sm" onClick={open} title={t("code.expandDiagram")} aria-label={t("code.expandDiagram")}>
              <Maximize2 size={12} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      {diagram}
    </div>
  );
}
