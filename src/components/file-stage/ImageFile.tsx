import { useEffect, useState } from "react";

import { MarkablePicture, type MarkupTarget } from "../ImageMarkup";
import { StageLoading, StageProblemState } from "./StageParts";
import { useStageFile, type StageFileProps } from "./use-stage-file";
import { DocumentPreviewError, readResponseBytes } from "@/lib/document-preview";

async function readPicture(response: Response, signal: AbortSignal): Promise<Blob> {
  const type = response.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) {
    await response.body?.cancel();
    throw new DocumentPreviewError("format");
  }
  return new Blob([await readResponseBytes(response, signal) as BlobPart], { type });
}

function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => { setUrl(null); URL.revokeObjectURL(made); };
  }, [blob]);
  return url;
}

export function ImageFileContent({ path, name, message, markup }: StageFileProps & { markup: MarkupTarget | null }) {
  const { value: picture, problem, fail, retry } = useStageFile({ path, message }, readPicture);
  const source = useObjectUrl(picture);
  if (problem) return <StageProblemState problem={problem} onRetry={retry} />;
  if (!picture || !source) return <StageLoading />;
  return <MarkablePicture source={source} picture={picture} name={name} target={markup} onUnreadable={() => fail("format")} />;
}
