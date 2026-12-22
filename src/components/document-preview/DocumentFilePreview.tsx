import { useCallback, type ComponentType } from "react";

import { StageLoading, StageProblemState } from "../file-stage/StageParts";
import { useStageFile, type StageFileProps } from "../file-stage/use-stage-file";
import { readResponseBytes, type DocumentKind, type DocumentProblem } from "@/lib/document-preview";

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

export function DocumentFileContent({ path, name, message, kind }: StageFileProps & { kind: DocumentKind }) {
  const read = useCallback(async (response: Response, signal: AbortSignal) => {
    const [bytes, { default: Viewer }] = await Promise.all([readResponseBytes(response, signal), VIEWERS[kind]()]);
    return { bytes, Viewer };
  }, [kind]);
  const { value: loaded, problem, fail, retry } = useStageFile({ path, message }, read);
  if (problem) return <StageProblemState problem={problem} onRetry={retry} />;
  if (!loaded) return <StageLoading />;
  const { Viewer, bytes } = loaded;
  return <Viewer bytes={bytes} name={name} onProblem={fail} />;
}
