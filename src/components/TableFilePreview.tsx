import { useCallback, useMemo } from "react";
import { StageGrid } from "./file-stage/StageGrid";
import { StageLoading, StageMessage, StageProblemState } from "./file-stage/StageParts";
import { useStageFile, type StageFileProps } from "./file-stage/use-stage-file";
import { DocumentPreviewError } from "@/lib/document-preview";
import { columnLetter } from "@/lib/file-quote";
import { TABLE_FILE_MAX_BYTES, type TextTable } from "@/lib/table-data";
import { t } from "@/lib/i18n";

/** A preview limit, not a download limit: chunked responses are bounded too. */
export async function readTableResponse(response: Response, signal: AbortSignal, maxBytes = TABLE_FILE_MAX_BYTES): Promise<string> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel(); throw new Error("size");
  }
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    while (true) {
      signal.throwIfAborted();
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) throw new Error("size");
      text += decoder.decode(part.value, { stream: true });
    }
    return text + decoder.decode();
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

type TableProblem = "columns" | "format";

function parseTable(text: string, delimiter: "," | "\t", signal: AbortSignal): Promise<TextTable> {
  const worker = new Worker(new URL("../lib/table-file.worker.ts", import.meta.url), { type: "module" });
  return new Promise<TextTable>((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    worker.onmessage = ({ data }: MessageEvent<{ table?: TextTable; error?: TableProblem }>) => {
      if (data.table) resolve(data.table);
      else reject(new DocumentPreviewError("format"));
    };
    worker.onerror = () => reject(new DocumentPreviewError("format"));
    worker.postMessage({ text, delimiter });
  }).finally(() => worker.terminate());
}

export function TableFileContent({ path, name, message, delimiter }: StageFileProps & { delimiter: "," | "\t" }) {
  const read = useCallback(async (response: Response, signal: AbortSignal) => parseTable(await readTableResponse(response, signal), delimiter, signal), [delimiter]);
  const { value: table, problem, retry } = useStageFile({ path, message }, read);
  const grid = useMemo(() => table && {
    letters: table.headers.map((_, index) => columnLetter(index)),
    rowNumbers: table.rows.map((_, index) => index + 2),
  }, [table]);
  if (problem) return <StageProblemState problem={problem} onRetry={retry} />;
  if (!table || !grid) return <StageLoading label={t("table.loading")} />;
  if (table.rows.length === 0) return <StageMessage>{t("table.empty")}</StageMessage>;
  return <StageGrid label={name} names={table.headers} letters={grid.letters} rows={table.rows} rowNumbers={grid.rowNumbers} />;
}
