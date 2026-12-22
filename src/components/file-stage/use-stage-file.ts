import { useCallback, useEffect, useState } from "react";

import type { StageProblem } from "./StageParts";
import { requestMessageFile, type MessageAttachmentContext } from "../AttachmentPreview";
import { DocumentPreviewError } from "@/lib/document-preview";

export interface StageFileProps { path: string; name: string; message: MessageAttachmentContext }

function problemOf(reason: unknown): StageProblem {
  if (reason instanceof DocumentPreviewError) return reason.problem;
  if ((reason as { code?: unknown } | null)?.code === "file_too_large" || (reason instanceof Error && reason.message === "size")) return "size";
  return reason instanceof TypeError && /decode|encod/i.test(reason.message) ? "format" : "load";
}

/** The open file as `read` returns it from the download. A `read` that is not a constant starts the download again. */
export function useStageFile<T>({ path, message: { threadId, messageId } }: Pick<StageFileProps, "path" | "message">, read: (response: Response, signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [value, setValue] = useState<T | null>(null);
  const [problem, fail] = useState<StageProblem | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fail(null);
    setValue(null);
    requestMessageFile(path, { threadId, messageId }, signal)
      .then((response) => read(response, signal))
      .then((result) => { if (!signal.aborted) setValue(result); }, (reason: unknown) => { if (!signal.aborted) fail(problemOf(reason)); });
    return () => controller.abort();
  }, [path, threadId, messageId, read, attempt]);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { value, problem, fail, retry };
}
