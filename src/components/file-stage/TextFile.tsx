import { useEffect, useState } from "react";

import { HIGHLIGHT_MAX_CHARS, highlightCode } from "../CodeBlock";
import { StageLoading, StageMessage, StageNotice, StageProblemState } from "./StageParts";
import { useStageFile, type StageFileProps } from "./use-stage-file";
import { useStageText } from "./use-stage-text";
import { t } from "@/lib/i18n";
import { readTextStart, type TextStart } from "@/lib/read-text-start";

/** Formats that read as prose or records, which wrap instead of scrolling sideways. */
const WRAPS = /\.(?:txt|text|log|jsonl)$/i;

export function TextFileContent({ path, name, message }: StageFileProps) {
  const { value: file, problem, retry } = useStageFile({ path, message }, readTextStart);
  if (problem) return <StageProblemState problem={problem} onRetry={retry} />;
  if (!file) return <StageLoading />;
  return <TextView file={file} name={name} />;
}

export function TextView({ file, name }: { file: TextStart; name: string }) {
  if (!file.text.trim()) return <StageMessage>{t("document.empty")}</StageMessage>;
  return <Code text={file.text} cut={file.cut} label={t("document.frameTitle", { name })} language={/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? ""} wrap={WRAPS.test(name)} />;
}

function useHighlighted(text: string, language: string): string | null {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setHtml(null);
    if (text.length <= HIGHLIGHT_MAX_CHARS) highlightCode(text, language).then((drawn) => { if (live) setHtml(drawn); }, () => {});
    return () => { live = false; };
  }, [text, language]);
  return html;
}

export function Code({ text, label, language, cut = false, wrap = false, zoom = 1 }: { text: string; label: string; language: string; cut?: boolean; wrap?: boolean; zoom?: number }) {
  const html = useHighlighted(text, language);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  useStageText({ root, scroller, drawn: html ?? text });
  return <div ref={setScroller} tabIndex={0} role="region" aria-label={label} className="stage-scroll min-h-0 flex-1 overflow-auto">
    {cut && <StageNotice>{t("stage.textCut")}</StageNotice>}
    {html
      ? <div ref={setRoot} data-lines="" data-wrap={wrap ? "" : undefined} style={{ zoom }} className="stage-code" dangerouslySetInnerHTML={{ __html: html }} />
      : <div ref={setRoot} data-lines="" data-wrap={wrap ? "" : undefined} style={{ zoom }} className="stage-code"><pre>{text}</pre></div>}
  </div>;
}
