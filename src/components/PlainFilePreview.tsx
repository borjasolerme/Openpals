import { useEffect, useMemo, useState } from "react";

import { requestMessageFile, type MessageAttachmentContext } from "./AttachmentPreview";
import { watchSelection } from "./file-stage/selection";
import { StageLoading, StageMessage } from "./file-stage/StageParts";
import { useShownZoom, useStage, useStageMatches } from "./file-stage/stage-context";
import { readTableResponse } from "./TableFilePreview";
import { Button } from "./ui/Button";
import { DocumentPreviewError, readResponseBytes } from "@/lib/document-preview";
import { findRanges, paintFind, revealRange } from "@/lib/find-in-dom";
import { t } from "@/lib/i18n";

export const TEXT_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

type Problem = "size" | "load" | "format";

function problemOf(reason: unknown): Problem {
  if (reason instanceof DocumentPreviewError) return reason.problem === "size" ? "size" : "load";
  if (reason instanceof Error && reason.message === "size") return "size";
  if (reason instanceof TypeError && /decode|encoding/i.test(reason.message)) return "format";
  return "load";
}

function Unshown({ problem, retry }: { problem: Problem; retry: () => void }) {
  return <StageMessage>
    <p role="alert" className="max-w-prose">{t(problem === "size" ? "document.tooLarge" : problem === "format" ? "document.invalid" : "document.loadFailed")}</p>
    {problem === "load" && <Button size="lg" onClick={retry}>{t("chat.retry")}</Button>}
  </StageMessage>;
}

export function ImageFileContent({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  const { zoom } = useStage();
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const factor = zoom === "fit" ? 1 : zoom;
  useShownZoom(Math.round(factor * 100));
  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setProblem(null);
    setSource(null);
    void (async () => {
      try {
        const response = await requestMessageFile(path, message, controller.signal);
        const mime = response.headers.get("content-type") ?? "";
        const bytes = await readResponseBytes(response, controller.signal);
        if (controller.signal.aborted) return;
        if (!mime.startsWith("image/")) { setProblem("format"); return; }
        url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
        setSource(url);
      } catch (reason) {
        if (!controller.signal.aborted) setProblem(problemOf(reason));
      }
    })();
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [path, message.threadId, message.messageId, attempt]);
  if (problem) return <Unshown problem={problem} retry={() => setAttempt(attempt + 1)} />;
  if (!source) return <StageLoading label={t("document.loading")} />;
  return <div tabIndex={0} aria-label={t("document.frameTitle", { name })}
    className="flex min-h-0 flex-1 overflow-auto p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">
    <img src={source} alt={name} onError={() => setProblem("format")}
      style={zoom === "fit" ? undefined : { width: `${factor * 100}%`, maxWidth: "none" }}
      className={zoom === "fit" ? "m-auto max-h-full max-w-full object-contain" : "m-auto h-auto"} />
  </div>;
}

export function TextFileContent({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  const { query, match, offerComment } = useStage();
  const [attempt, setAttempt] = useState(0);
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [body, setBody] = useState<HTMLPreElement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    setText(null);
    void (async () => {
      try {
        const response = await requestMessageFile(path, message, controller.signal);
        const read = await readTableResponse(response, controller.signal, TEXT_PREVIEW_MAX_BYTES);
        if (!controller.signal.aborted) setText(read);
      } catch (reason) {
        if (!controller.signal.aborted) setProblem(problemOf(reason));
      }
    })();
    return () => controller.abort();
  }, [path, message.threadId, message.messageId, attempt]);
  const ranges = useMemo(() => (body && query.trim() ? findRanges(body, query) : []), [body, query, text]);
  useStageMatches(text === null ? 0 : ranges.length);
  useEffect(() => {
    const active = ranges[match] ?? null;
    paintFind(window, ranges, active);
    if (active && body) revealRange(active, body);
  }, [ranges, match, body]);
  useEffect(() => () => paintFind(window, [], null), []);
  useEffect(() => {
    if (body) return watchSelection({ document, root: body, offer: offerComment });
  }, [body, offerComment]);
  if (problem) return <Unshown problem={problem} retry={() => setAttempt(attempt + 1)} />;
  if (text === null) return <StageLoading label={t("document.loading")} />;
  if (!text.trim()) return <StageMessage><p>{t("document.empty")}</p></StageMessage>;
  return <pre ref={setBody} tabIndex={0} aria-label={t("document.frameTitle", { name })}
    className="min-h-0 flex-1 overflow-auto bg-panel p-4 font-mono text-base leading-normal whitespace-pre-wrap break-words text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">{text}</pre>;
}
