import { Eye, Table2 } from "lucide-react";

import type { MessageAttachmentContext, useLocalFileSave } from "./AttachmentPreview";
import { openFileStage, stageKind, type StageKind } from "@/lib/file-stage";
import { t } from "@/lib/i18n";

const LABELS: Record<StageKind, "html.preview" | "table.preview" | "document.preview" | "image.preview" | "text.preview" | "video.preview" | "audio.preview"> = {
  html: "html.preview", table: "table.preview", markdown: "document.preview", pdf: "document.preview", docx: "document.preview",
  sheet: "document.preview", image: "image.preview", text: "text.preview", json: "text.preview", video: "video.preview", audio: "audio.preview",
};

/** Whether a file opens in the file stage, under what name, and the call that opens it. */
export function filePreview(path: string, name: string, message?: MessageAttachmentContext) {
  const kind = message ? stageKind({ path, name }) : null;
  return {
    kind,
    opens: kind !== null,
    label: kind ? t(LABELS[kind], { name }) : "",
    show: (event: { currentTarget: HTMLElement }) => { if (kind && message) openFileStage({ path, name, message }, event.currentTarget); },
  };
}

/** A file's own button: a file the stage can show opens there, any other file saves. */
export function fileNameAction(preview: ReturnType<typeof filePreview>, save: ReturnType<typeof useLocalFileSave>, name: string) {
  if (preview.opens) return { onClick: preview.show, disabled: false, "aria-label": preview.label };
  return { onClick: () => void save.save(), disabled: save.state === "saving", "aria-label": save.retryable ? t("attach.retrySaveAria", { name }) : t("attach.saveAria", { name }) };
}

/** Opens a file the stage can show; renders nothing for any other. */
export function FilePreviewButton({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  const preview = filePreview(path, name, message);
  if (!preview.opens) return null;
  return <button type="button" className="table-action" title={preview.label} aria-label={preview.label} onClick={preview.show}>
    {preview.kind === "table" ? <Table2 size={14} /> : <Eye size={14} />}
  </button>;
}
