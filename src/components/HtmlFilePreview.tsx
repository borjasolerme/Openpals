import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Check, Download, ExternalLink, LoaderCircle, RotateCcw } from "lucide-react";
import type { useLocalFileSave } from "./AttachmentPreview";
import { StageLoading, StageProblemState } from "./file-stage/StageParts";
import { StagePill, StagePillButton } from "./file-stage/StageHeader";
import { useStage, useStageZoom } from "./file-stage/stage-context";
import { Code } from "./file-stage/TextFile";
import { useStageFile, type StageFileProps } from "./file-stage/use-stage-file";
import { readTableResponse } from "./TableFilePreview";
import { SegmentedControl } from "./ui/SegmentedControl";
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
  return <StagePillButton label={t("html.openInBrowser", { name })} onClick={() => {
    onError("");
    open(source, name).catch((reason: unknown) => onError(reason instanceof Error && reason.message ? reason.message : t("html.openFailed")));
  }}><ExternalLink size={15} /></StagePillButton>;
}

const readPage = (response: Response, signal: AbortSignal) => readTableResponse(response, signal, HTML_PREVIEW_MAX_BYTES);

type HtmlView = "page" | "source";

export function HtmlFileContent({ path, name, message }: StageFileProps) {
  const { actions, commenting, takeFocus } = useStage();
  const page = useRef<HTMLDivElement>(null);
  const zoom = useStageZoom();
  const [view, setView] = useState<HtmlView>("page");
  const [openFailed, setOpenFailed] = useState("");
  const { value: source, problem, retry } = useStageFile({ path, message }, readPage);
  useEffect(() => {
    // The sandboxed page keeps its keys, so a click on it would leave Escape and Find unheard. Chromium hands the frame
    // its focus only after `blur`, so taking it back has to wait for that.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveBack = () => {
      timer = setTimeout(() => { if (document.activeElement && page.current?.contains(document.activeElement)) takeFocus(); });
    };
    window.addEventListener("blur", giveBack);
    return () => { clearTimeout(timer); window.removeEventListener("blur", giveBack); };
  }, [takeFocus]);
  if (problem) return <StageProblemState problem={problem} onRetry={retry} />;
  if (source === null) return <StageLoading label={t("html.loading")} />;
  return <>
    {actions && createPortal(<>
      <SegmentedControl label={t("html.view")} value={view} onChange={setView} className="h-9 max-lg:hidden"
        options={[{ value: "page", label: t("html.page") }, { value: "source", label: t("html.code") }]} />
      <StagePill>
        <StagePillButton label={t("html.reload")} onClick={retry}><RotateCcw size={15} /></StagePillButton>
        <OpenInBrowserButton source={source} name={name} onError={setOpenFailed} />
      </StagePill>
    </>, actions)}
    {openFailed && <p role="alert" className="absolute inset-x-0 top-15 z-[2] px-4 text-end text-sm text-danger">{openFailed}</p>}
    {view === "source"
      ? <Code text={source} label={t("html.sourceOf", { name })} language="html" wrap zoom={zoom} />
      : <div className="stage-inset flex min-h-0 flex-1 flex-col">
        <div ref={page} className="relative flex min-h-0 flex-1">
          <HtmlPreviewFrame source={source} name={name} zoom={zoom} />
          {/* Security: the page's own document stays out of reach, so a comment on it is on an area of this cover. */}
          {commenting && <div data-stage-ground="" className="absolute inset-0" />}
        </div>
      </div>}
  </>;
}

/** Security: the frame's sandbox stays empty, so the window around it can scale the page but never reach into it. */
export function HtmlPreviewFrame({ source, name, zoom = 1 }: { source: string; name: string; zoom?: number }) {
  const scaled: CSSProperties | undefined = zoom === 1 ? undefined : { width: `${100 / zoom}%`, height: `${100 / zoom}%`, transform: `scale(${zoom})`, transformOrigin: "0 0" };
  return <div className="min-h-0 flex-1 overflow-hidden bg-white">
    <iframe sandbox="" referrerPolicy="no-referrer" srcDoc={htmlPreviewDocument(source)} title={t("html.frameTitle", { name })} style={scaled} className="size-full border-0 bg-white" />
  </div>;
}
