import { useEffect, useState, type ComponentType } from "react";
import { Download, LoaderCircle } from "lucide-react";

import { requestMessageFile, type MessageAttachmentContext } from "../AttachmentPreview";
import { StageLoading, StageMessage } from "../file-stage/StageParts";
import { useStage } from "../file-stage/stage-context";
import { Button } from "../ui/Button";
import { DocumentPreviewError, readResponseBytes, type DocumentKind, type DocumentProblem } from "@/lib/document-preview";
import { t } from "@/lib/i18n";

export interface DocumentViewerProps {
  bytes: Uint8Array;
  name: string;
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

function loadProblem(reason: unknown): DocumentProblem {
  if (reason instanceof DocumentPreviewError) return reason.problem;
  return (reason as { code?: unknown } | null)?.code === "file_too_large" ? "size" : "load";
}

export function DocumentFileContent({ path, name, message, kind }: { path: string; name: string; message: MessageAttachmentContext; kind: DocumentKind }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ bytes: Uint8Array; Viewer: Viewer } | null>(null);
  const [problem, setProblem] = useState<DocumentProblem | null>(null);
  const { save } = useStage();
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
  if (problem) {
    return <StageMessage>
      <p role="alert" className="max-w-prose text-ink-secondary">{t(PROBLEM_TEXT[problem])}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {problem === "load" && <Button size="lg" onClick={() => setAttempt(attempt + 1)}>{t("chat.retry")}</Button>}
        <Button size="lg" disabled={save.state === "saving"} className="disabled:cursor-wait" onClick={() => void save.save()}>
          {save.state === "saving" ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
          {t(save.state === "saved" ? "attach.downloaded" : "document.download")}
        </Button>
      </div>
    </StageMessage>;
  }
  if (!loaded) return <DocumentLoading />;
  const { Viewer, bytes } = loaded;
  return <Viewer bytes={bytes} name={name} onProblem={setProblem} />;
}

function DocumentLoading() {
  return <StageLoading label={t("document.loading")} />;
}
