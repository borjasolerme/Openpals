import { Eye, Table2 } from "lucide-react";

import type { MessageAttachmentContext } from "./AttachmentPreview";
import { openFileStage, stageKind } from "@/lib/file-stage";
import { t } from "@/lib/i18n";

const LABELS = { html: "html.preview", table: "table.preview", markdown: "document.preview", pdf: "document.preview", docx: "document.preview", sheet: "document.preview" } as const;

export function FilePreviewButton({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  const kind = stageKind({ path, name });
  if (!kind) return null;
  const label = t(LABELS[kind], { name });
  return <button type="button" className="table-action" title={label} aria-label={label} onClick={(event) => openFileStage({ path, name, message }, event.currentTarget)}>
    {kind === "table" ? <Table2 size={14} /> : <Eye size={14} />}
  </button>;
}
