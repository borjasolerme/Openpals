import { useEffect, useMemo, useState } from "react";
import { requestMessageFile, type MessageAttachmentContext } from "./AttachmentPreview";
import { StageGrid } from "./file-stage/StageGrid";
import { StageLoading, StageMessage } from "./file-stage/StageParts";
import { columnLetter } from "@/lib/file-quote";
import { TABLE_FILE_MAX_BYTES, type TextTable } from "@/lib/table-data";
import { t } from "@/lib/i18n";
import { Button } from "./ui/Button";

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

export function TableFileContent({ path, name, message, delimiter }: {
  path: string; name: string; message: MessageAttachmentContext; delimiter: "," | "\t";
}) {
  const [attempt, setAttempt] = useState(0);
  const [table, setTable] = useState<TextTable | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let worker: Worker | undefined;
    setError(null);
    setTable(null);
    const fail = (reason: string) => {
      if (!controller.signal.aborted) setError(reason);
      worker?.terminate();
    };
    void (async () => {
      try {
        const response = await requestMessageFile(path, message, controller.signal);
        const text = await readTableResponse(response, controller.signal);
        controller.signal.throwIfAborted();
        worker = new Worker(new URL("../lib/table-file.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (event: MessageEvent<{ table?: TextTable; error?: string }>) => {
          if (event.data.error) fail(event.data.error);
          else if (!controller.signal.aborted && event.data.table) setTable(event.data.table);
          worker?.terminate();
        };
        worker.onerror = () => fail("format");
        worker.postMessage({ text, delimiter });
      } catch (reason) { fail(reason instanceof Error && reason.message === "size" ? "size" : "load"); }
    })();
    return () => { controller.abort(); worker?.terminate(); };
  }, [path, message.threadId, message.messageId, delimiter, attempt]);
  const grid = useMemo(() => table && {
    letters: table.headers.map((_, index) => columnLetter(index)),
    rowNumbers: table.rows.map((_, index) => index + 2),
  }, [table]);
  if (error) return <StageMessage><p role="alert">{t(error === "size" ? "table.tooLarge" : error === "columns" || error === "format" ? "table.invalid" : "table.loadFailed")}</p><Button size="lg" onClick={() => setAttempt(attempt + 1)}>{t("chat.retry")}</Button></StageMessage>;
  if (!table || !grid) return <StageLoading label={t("table.loading")} />;
  if (table.rows.length === 0) return <StageMessage><p>{t("table.empty")}</p></StageMessage>;
  return <StageGrid label={name} headers={table.headers} letters={grid.letters} rows={table.rows} rowNumbers={grid.rowNumbers} />;
}
