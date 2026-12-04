import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Download, Eye, LoaderCircle } from "lucide-react";

import { requestMessageFile, useLocalFileSave, type MessageAttachmentContext } from "../AttachmentPreview";
import { SaveIconButton } from "../HtmlFilePreview";
import { TableDialog } from "../RichTable";
import { DocumentPreviewError, readResponseBytes, type DocumentKind, type DocumentProblem } from "@/lib/document-preview";
import { t } from "@/lib/i18n";

export interface DocumentViewerProps {
  bytes: Uint8Array;
  name: string;
  /** The viewer's own toolbar places these (the download button) at its end. */
  actions: ReactNode;
  onProblem: (problem: DocumentProblem) => void;
}

type Viewer = ComponentType<DocumentViewerProps>;

/** Each reader (pdf.js, mammoth, SheetJS) is its own chunk, fetched the first time a document of its kind opens. */
const VIEWERS: Record<DocumentKind, () => Promise<{ default: Viewer }>> = {
  pdf: () => import("./PdfPreview"),
  docx: () => import("./DocxPreview"),
  sheet: () => import("./SheetPreview"),
};

const PROBLEM_TEXT = {
  size: "document.tooLarge",
  load: "document.loadFailed",
  format: "document.invalid",
  password: "document.password",
} as const;

export function DocumentFileButton({ path, name, message, kind }: { path: string; name: string; message: MessageAttachmentContext; kind: DocumentKind }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const label = t("document.preview", { name });
  return <>
    <button ref={trigger} type="button" className="table-action" title={label} aria-label={label} onClick={() => setOpen(true)}><Eye size={14} /></button>
    {open && <TableDialog title={name} returnFocus={trigger.current} onClose={() => setOpen(false)}>
      <DocumentFileContent key={`${message.threadId}:${message.messageId}:${path}`} path={path} name={name} message={message} kind={kind} />
    </TableDialog>}
  </>;
}

function loadProblem(reason: unknown): DocumentProblem {
  if (reason instanceof DocumentPreviewError) return reason.problem;
  return (reason as { code?: unknown } | null)?.code === "file_too_large" ? "size" : "load";
}

function DocumentFileContent({ path, name, message, kind }: { path: string; name: string; message: MessageAttachmentContext; kind: DocumentKind }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ bytes: Uint8Array; Viewer: Viewer } | null>(null);
  const [problem, setProblem] = useState<DocumentProblem | null>(null);
  const save = useLocalFileSave(path, name, message);
  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    setLoaded(null);
    void (async () => {
      try {
        const [bytes, viewer] = await Promise.all([
          requestMessageFile(path, message, controller.signal).then((response) => readResponseBytes(response, controller.signal)),
          VIEWERS[kind](),
        ]);
        if (!controller.signal.aborted) setLoaded({ bytes, Viewer: viewer.default });
      } catch (reason) {
        if (!controller.signal.aborted) setProblem(loadProblem(reason));
      }
    })();
    return () => controller.abort();
  }, [path, message.threadId, message.messageId, kind, attempt]);
  const download = <SaveIconButton name={name} save={save} retryable={save.retryable} />;
  const saveFailed = save.state === "failed" && <p role="alert" className="text-end text-sm text-danger">{save.reason}</p>;
  if (problem) {
    return <div className="flex flex-col items-center gap-3 p-8 text-center text-lg">
      <p role="alert" className="max-w-prose text-ink-secondary">{t(PROBLEM_TEXT[problem])}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {problem === "load" && <button type="button" className="rounded-lg border border-hairline px-3 py-2 hover:bg-raised" onClick={() => setAttempt(attempt + 1)}>{t("chat.retry")}</button>}
        <button type="button" disabled={save.state === "saving"} className="inline-flex items-center gap-2 rounded-lg border border-hairline px-3 py-2 hover:bg-raised disabled:cursor-wait" onClick={() => void save.save()}>
          {save.state === "saving" ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
          {t(save.state === "saved" ? "attach.downloaded" : "document.download")}
        </button>
      </div>
      {saveFailed}
    </div>;
  }
  if (!loaded) return <DocumentLoading />;
  const { Viewer, bytes } = loaded;
  return <div className="flex flex-col gap-2">
    <Viewer bytes={bytes} name={name} actions={download} onProblem={setProblem} />
    {saveFailed}
  </div>;
}

export function DocumentLoading() {
  return <div role="status" className="flex items-center justify-center gap-2 p-12 text-lg text-ink-secondary"><LoaderCircle size={16} className="animate-spin" />{t("document.loading")}</div>;
}

/** A bar above a document: what is shown, then the actions. */
export function DocumentToolbar({ children, actions }: { children?: ReactNode; actions: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-ink-secondary">{children}</div>
    <div className="flex items-center gap-1">{actions}</div>
  </div>;
}

export function DocumentNotice({ children }: { children: ReactNode }) {
  return <p role="note" className="rounded-lg border border-hairline/40 bg-inset px-3 py-2 text-sm text-ink-secondary">{children}</p>;
}
