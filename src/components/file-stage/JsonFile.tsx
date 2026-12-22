import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";

import { StageLoading, StageProblemState } from "./StageParts";
import { TextView } from "./TextFile";
import { useStageFile, type StageFileProps } from "./use-stage-file";
import { useStageText } from "./use-stage-text";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { readTextStart } from "@/lib/read-text-start";

const OPEN_LEVELS = 2;
const PAGE = 200;

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

function parse(text: string): { json: Json } | null {
  try {
    return { json: JSON.parse(text) as Json };
  } catch {
    return null;
  }
}

/** A JSON file as a tree, or as text when it does not parse. */
export function JsonFileContent({ path, name, message }: StageFileProps) {
  const { value: file, problem, retry } = useStageFile({ path, message }, readTextStart);
  const parsed = useMemo(() => file && !file.cut ? parse(file.text) : null, [file]);
  if (problem) return <StageProblemState problem={problem} onRetry={retry} />;
  if (!file) return <StageLoading />;
  return parsed ? <JsonTree json={parsed.json} name={name} /> : <TextView file={file} name={name} />;
}

function JsonTree({ json, name }: { json: Json; name: string }) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [drawn, setDrawn] = useState(0);
  useStageText({ root, scroller, drawn });
  return <div ref={setScroller} tabIndex={0} role="region" aria-label={t("document.frameTitle", { name })} className="stage-scroll min-h-0 flex-1 overflow-auto">
    <div ref={setRoot} className="mx-auto max-w-215 px-6 py-4 font-mono text-sm/5.5 text-ink">
      <JsonNode value={json} path="$" level={0} onDraw={() => setDrawn((count) => count + 1)} />
    </div>
  </div>;
}

const isBranch = (value: Json): value is Json[] | { [key: string]: Json } => typeof value === "object" && value !== null;
const pathOf = (parent: string, key: string, inList: boolean) => inList ? `${parent}[${key}]` : /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;

function JsonNode({ label, value, path, level, onDraw }: { label?: string; value: Json; path: string; level: number; onDraw: () => void }) {
  const branch = isBranch(value);
  const inList = Array.isArray(value);
  const entries = useMemo(() => branch ? Object.entries(value) : [], [branch, value]);
  const [open, setOpen] = useState(level < OPEN_LEVELS);
  const [shown, setShown] = useState(PAGE);
  const [start, end] = inList ? "[]" : "{}";
  const expands = entries.length > 0;
  return <div>
    <div data-comment-block="" data-comment-place={path} className={cn("flex min-w-0 items-start", !expands && "ps-4")}>
      {expands && <button type="button" aria-expanded={open} aria-label={t(open ? "stage.json.close" : "stage.json.open", { path })} onClick={() => { setOpen(!open); onDraw(); }}
        className="flex h-5.5 w-4 shrink-0 items-center justify-center text-ink-tertiary hover:text-ink">
        <ChevronRight size={12} aria-hidden="true" className={cn("transition-transform duration-fast", open && "rotate-90")} />
      </button>}
      <span className="min-w-0 break-words whitespace-pre-wrap">
        {label !== undefined && <><span className="text-warning">{label}</span><span className="text-ink-tertiary">: </span></>}
        {branch
          ? <span className="text-ink-tertiary">{open && expands ? start : `${start}${expands ? "…" : ""}${end}`}{expands && ` ${entries.length.toLocaleString()}`}</span>
          : <span className={typeof value === "string" ? "text-success" : "text-accent-text"}>{JSON.stringify(value)}</span>}
      </span>
    </div>
    {expands && open && <div className="ms-1.75 border-s border-line ps-2.25">
      {entries.slice(0, shown).map(([key, child]) => <JsonNode key={key} label={key} value={child} path={pathOf(path, key, inList)} level={level + 1} onDraw={onDraw} />)}
      {entries.length > shown && <button type="button" onClick={() => { setShown(shown + PAGE); onDraw(); }} className="ps-4 text-accent-text hover:underline">
        {t("stage.json.more", { count: entries.length - shown })}
      </button>}
    </div>}
  </div>;
}
