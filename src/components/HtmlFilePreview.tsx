import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Check, Code2, Download, ExternalLink, Eye, LoaderCircle, RotateCcw } from "lucide-react";
import { requestMessageFile, type useLocalFileSave, type MessageAttachmentContext } from "./AttachmentPreview";
import { watchSelection } from "./file-stage/selection";
import { StageLoading, StageMessage } from "./file-stage/StageParts";
import { useShownZoom, useStage, useStageMatches } from "./file-stage/stage-context";
import { readTableResponse } from "./TableFilePreview";
import { Button } from "./ui/Button";
import { openFileStage } from "@/lib/file-stage";
import { findRanges, paintFind, revealRange } from "@/lib/find-in-dom";
import { t } from "@/lib/i18n";
import { desktopShowsOtherServer } from "@/lib/other-server";

export const HTML_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

/** Security: the frame may draw what the file carries inline, and fetch nothing at all. */
export const HTML_PREVIEW_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:";

export function isHtmlFile(name: string): boolean {
  return /\.html?$/i.test(name);
}

/** Security: `<base target="_blank">` turns every link into a popup, which the empty sandbox blocks, so the frame never navigates. */
export function htmlPreviewDocument(source: string): string {
  return `<meta http-equiv="Content-Security-Policy" content="${HTML_PREVIEW_CSP}"><base target="_blank">${source}`;
}

/** The desktop app opens a copy of the page in this computer's default browser. Security: never on the web, where a page
 * would have to run on the app's own origin, nor while the window shows another computer. */
function htmlBrowserBridge(): ((source: string, name: string) => Promise<unknown>) | undefined {
  if (typeof window === "undefined" || desktopShowsOtherServer()) return undefined;
  return window.ogb?.openHtmlInBrowser;
}

export function useHtmlPreview(path: string, name: string, message?: MessageAttachmentContext) {
  const html = message !== undefined && (isHtmlFile(name) || isHtmlFile(path));
  return {
    html,
    show: (event: { currentTarget: HTMLElement }) => { if (html && message) openFileStage({ path, name, message }, event.currentTarget); },
    dialog: null,
  };
}

/** A file chip's name button: an HTML file's name opens its preview, any other file's name saves it. */
export function chipNameAction(preview: ReturnType<typeof useHtmlPreview>, save: ReturnType<typeof useLocalFileSave>, name: string, retryable: boolean) {
  if (preview.html) return { onClick: preview.show, disabled: false, "aria-label": t("html.preview", { name }) };
  return { onClick: () => void save.save(), disabled: save.state === "saving", "aria-label": retryable ? t("attach.retrySaveAria", { name }) : t("attach.saveAria", { name }) };
}

/** Saves a file whose name opens its preview instead. */
export function SaveIconButton({ name, save, retryable }: { name: string; save: ReturnType<typeof useLocalFileSave>; retryable: boolean }) {
  const label = retryable ? t("attach.retrySaveAria", { name }) : t("attach.saveAria", { name });
  return (
    <button type="button" className="table-action" aria-label={label} title={label} disabled={save.state === "saving"} onClick={() => void save.save()}>
      {save.state === "saving" ? (
        <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
      ) : save.state === "saved" ? (
        <Check size={14} className="text-success" aria-hidden="true" />
      ) : retryable ? (
        <RotateCcw size={14} className="text-danger" aria-hidden="true" />
      ) : (
        <Download size={14} aria-hidden="true" />
      )}
    </button>
  );
}

export function OpenInBrowserButton({ source, name, onError }: { source: string; name: string; onError: (reason: string) => void }) {
  const open = htmlBrowserBridge();
  if (!open) return null;
  const label = t("html.openInBrowser", { name });
  return <button type="button" className="table-action" aria-label={label} title={label} onClick={() => {
    onError("");
    open(source, name).catch((reason: unknown) => onError(reason instanceof Error && reason.message ? reason.message : t("html.openFailed")));
  }}><ExternalLink size={14} /></button>;
}

export function HtmlFileContent({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  const { zoom, actions } = useStage();
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState<"size" | "load" | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [openFailed, setOpenFailed] = useState("");
  const factor = zoom === "fit" ? 1 : zoom;
  useShownZoom(Math.round(factor * 100));
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setSource(null);
    void (async () => {
      try {
        const response = await requestMessageFile(path, message, controller.signal);
        const text = await readTableResponse(response, controller.signal, HTML_PREVIEW_MAX_BYTES);
        if (!controller.signal.aborted) setSource(text);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error && reason.message === "size" ? "size" : "load");
      }
    })();
    return () => controller.abort();
  }, [path, message.threadId, message.messageId, attempt]);
  if (error) return <StageMessage><p role="alert">{t(error === "size" ? "html.tooLarge" : "html.loadFailed")}</p><Button size="lg" onClick={() => setAttempt(attempt + 1)}>{t("chat.retry")}</Button></StageMessage>;
  if (source === null) return <StageLoading label={t("html.loading")} />;
  return <>
    {actions && createPortal(<>
      <button type="button" className="table-action" aria-pressed={showSource} aria-label={t(showSource ? "html.rendered" : "html.source")} title={t(showSource ? "html.rendered" : "html.source")} onClick={() => setShowSource(!showSource)}>{showSource ? <Eye size={14} /> : <Code2 size={14} />}</button>
      <button type="button" className="table-action" aria-label={t("html.reload")} title={t("html.reload")} onClick={() => setAttempt(attempt + 1)}><RotateCcw size={14} /></button>
      <OpenInBrowserButton source={source} name={name} onError={setOpenFailed} />
    </>, actions)}
    {openFailed && <p role="alert" className="shrink-0 border-b border-hairline/40 bg-panel px-4 py-1.5 text-end text-sm text-danger">{openFailed}</p>}
    {showSource ? <HtmlSource source={source} name={name} factor={factor} /> : <HtmlPreviewFrame source={source} name={name} zoom={factor} />}
  </>;
}

const SOURCE_FONT_SIZE = 13;

function lineAt(node: Node, offset: number): number {
  return (node.textContent ?? "").slice(0, offset).split("\n").length;
}

function sourceLines(range: Range): string {
  const first = lineAt(range.startContainer, range.startOffset), last = lineAt(range.endContainer, range.endOffset);
  return last > first ? t("stage.place.lines", { first, last }) : t("stage.place.line", { line: first });
}

function HtmlSource({ source, name, factor }: { source: string; name: string; factor: number }) {
  const { query, match, offerComment } = useStage();
  const [code, setCode] = useState<HTMLPreElement | null>(null);
  const ranges = useMemo(() => (code && query.trim() ? findRanges(code, query) : []), [code, query, source]);
  useStageMatches(ranges.length);
  useEffect(() => {
    const active = ranges[match] ?? null;
    paintFind(window, ranges, active);
    if (active && code) revealRange(active, code);
  }, [ranges, match, code, factor]);
  useEffect(() => () => paintFind(window, [], null), []);
  useEffect(() => {
    if (code) return watchSelection({ document, root: code, place: sourceLines, offer: offerComment });
  }, [code, offerComment]);
  return <pre ref={setCode} tabIndex={0} aria-label={t("html.sourceOf", { name })} style={{ fontSize: SOURCE_FONT_SIZE * factor }}
    className="min-h-0 flex-1 overflow-auto bg-panel p-4 font-mono leading-normal whitespace-pre-wrap break-words text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">{source}</pre>;
}

/** Security: the frame's sandbox stays empty, so the window around it can scale the page but never reach into it. */
export function HtmlPreviewFrame({ source, name, zoom = 1 }: { source: string; name: string; zoom?: number }) {
  const scaled: CSSProperties | undefined = zoom === 1 ? undefined : { width: `${100 / zoom}%`, height: `${100 / zoom}%`, transform: `scale(${zoom})`, transformOrigin: "0 0" };
  return <div className="min-h-0 flex-1 overflow-hidden bg-white">
    <iframe sandbox="" referrerPolicy="no-referrer" srcDoc={htmlPreviewDocument(source)} title={t("html.frameTitle", { name })} style={scaled} className="size-full border-0 bg-white" />
  </div>;
}
