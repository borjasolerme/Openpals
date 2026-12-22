import { Check, Download, Eye, RotateCcw } from "lucide-react";

import type { TranscriptFileAttachment } from "@/lib/composer-attachments";
import { cn } from "@/lib/cn";
import { fileExtension, fileKind, fileSizeLabel, type FileKind } from "@/lib/file-kind";
import { t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import type { LocaleKey } from "@/locales";
import { OutsideWorkspaceFile, saveFailureText, useLocalFileSave, type MessageAttachmentContext } from "./AttachmentPreview";
import { fileNameAction, filePreview } from "./file-preview";
import { SaveIconButton } from "./HtmlFilePreview";
import { Spinner } from "./ui/Spinner";

const STRIPE: Record<FileKind, string> = {
  pdf: "text-danger",
  document: "text-accent",
  text: "text-accent",
  sheet: "text-success",
  slides: "text-warning",
  code: "text-[color:var(--identity-purple,var(--color-accent))]",
  archive: "text-ink-tertiary",
  image: "text-ink-tertiary",
  video: "text-ink-tertiary",
  audio: "text-ink-tertiary",
  other: "text-ink-tertiary",
};

const KIND_LABEL: Record<FileKind, LocaleKey> = {
  pdf: "attach.kind.pdf",
  document: "attach.kind.document",
  text: "attach.kind.text",
  sheet: "attach.kind.sheet",
  slides: "attach.kind.slides",
  code: "attach.kind.code",
  archive: "attach.kind.archive",
  image: "attach.image",
  video: "attach.video",
  audio: "attach.kind.audio",
  other: "attach.file",
};

function PageMarks({ kind }: { kind: FileKind }) {
  if (kind === "sheet") {
    return (
      <g fill="none" strokeWidth="1.25">
        <rect x="8.5" y="14.5" width="19" height="13" rx="1.5" />
        <path d="M8.5 21h19M18 14.5v13" />
      </g>
    );
  }
  if (kind === "slides") {
    return (
      <g fill="none" strokeWidth="1.25">
        <rect x="8.5" y="14.5" width="19" height="11" rx="1.5" />
        <path d="M14 28.5h8" strokeLinecap="round" />
      </g>
    );
  }
  if (kind === "code") return <path d="M9 16h8M12 20.5h11M12 25h7M9 29.5h6" fill="none" strokeWidth="1.5" strokeLinecap="round" />;
  if (kind === "archive") return <path d="M18 13v17" fill="none" strokeWidth="2" strokeDasharray="2 2" />;
  return <path d="M9 16h13M9 20.5h18M9 25h18M9 29.5h10" fill="none" strokeWidth="1.5" strokeLinecap="round" />;
}

export function FileThumbnail({ kind, className }: { kind: FileKind; className?: string }) {
  return (
    <svg viewBox="0 0 36 44" width="36" height="44" aria-hidden="true" data-file-kind={kind} className={cn("shrink-0", STRIPE[kind], className)}>
      <path d="M8 1h15l10 10v27a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V6a5 5 0 0 1 5-5z" className="fill-inset stroke-line-strong" />
      <path d="M23 1v6a4 4 0 0 0 4 4h6" fill="none" className="stroke-line-strong" />
      <g className="stroke-ink-quaternary"><PageMarks kind={kind} /></g>
      <path d="M3 35h30v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z" fill="currentColor" />
    </svg>
  );
}

export function fileCardDetail(name: string, bytes?: number): string {
  const kind = fileKind(name);
  const extension = fileExtension(name).toUpperCase();
  return [
    t(KIND_LABEL[kind]),
    extension && kind !== "pdf" ? extension : "",
    bytes === undefined ? "" : fileSizeLabel(bytes),
  ].filter(Boolean).join(" · ");
}

const CARD = "chat-card w-88.5 max-w-full overflow-hidden text-start";
const SMALL_PAGE = "h-10 w-auto";
const NAME = "block truncate text-lg font-medium leading-5 text-ink [unicode-bidi:isolate]";
const DETAIL = "mt-0.5 block truncate text-base text-ink-secondary";

/** Security: transcript paths stay inert until the person asks the desktop shell to validate and save a copy. */
export function FileCard({ file, message, linked = false, className }: {
  file: TranscriptFileAttachment;
  message?: MessageAttachmentContext;
  linked?: boolean;
  className?: string;
}) {
  const save = useLocalFileSave(file.path, file.name, message);
  const preview = filePreview(file.path, file.name, message);
  const kind = fileKind(file.name);
  const failed = save.state === "failed";
  const simple = !useAdvancedMode();
  const card = cn(CARD, simple && "rounded-file", className);
  if (!message || (!file.private && !linked)) {
    return (
      <div data-file-card={kind} title={t("attach.legacyFile", { name: file.name })} className={cn(card, "flex min-h-16 items-center", simple ? "gap-2.5 p-4" : "gap-3 px-3 py-2.5")}>
        <FileThumbnail kind={kind} className={cn("opacity-60", simple && SMALL_PAGE)} />
        <span className="min-w-0 flex-1">
          <span dir="auto" className={NAME}>{file.name}</span>
          <span className={DETAIL}>{t("attach.unavailable")}</span>
        </span>
      </div>
    );
  }
  return (
    <div
      data-file-card={kind}
      title={save.state === "saved" && save.savedTo ? t("attach.savedTo", { path: save.savedTo }) : file.name}
      className={card}
    >
      <div className={cn("flex items-center", simple ? "group/file relative" : "gap-0.5 p-1 pe-2")}>
        <button
          type="button"
          {...fileNameAction(preview, save, file.name)}
          className={cn("flex min-w-0 flex-1 items-center text-start text-ink-secondary transition-colors hover:bg-fill-subtle hover:text-ink disabled:cursor-wait disabled:hover:bg-transparent",
            simple ? "gap-2.5 rounded-file p-4 touch:pe-14" : "min-h-14 gap-3 rounded-3xl px-2 py-1.5")}
        >
          <FileThumbnail kind={kind} className={simple ? SMALL_PAGE : undefined} />
          <span className="min-w-0 flex-1">
            <span dir="auto" className={NAME}>{file.name}</span>
            <span className={DETAIL}>{fileCardDetail(file.name, save.bytes)}</span>
          </span>
          {simple && (preview.opens || save.state === "idle") ? null : preview.opens ? <Eye size={15} className="shrink-0" aria-hidden="true" /> : save.state === "saving" ? (
            <Spinner size={15} />
          ) : save.state === "saved" ? (
            <Check size={15} className="shrink-0 text-success" aria-hidden="true" />
          ) : failed ? (
            save.retryable && <RotateCcw size={15} className="shrink-0 text-danger" aria-hidden="true" />
          ) : (
            <Download size={15} className="shrink-0" aria-hidden="true" />
          )}
        </button>
        {simple ? (preview.opens || save.state === "idle") && (
          <span className={cn("absolute end-4 rounded-full bg-composer transition-opacity duration-fast group-hover/file:opacity-100 focus-within:opacity-100 touch:opacity-100",
            save.state === "idle" && "opacity-0", !preview.opens && "pointer-events-none p-1.5 text-ink-secondary")}>
            {preview.opens ? <SaveIconButton name={file.name} save={save} retryable={save.retryable} /> : <Download size={15} aria-hidden="true" />}
          </span>
        ) : preview.opens && <SaveIconButton name={file.name} save={save} retryable={save.retryable} />}
      </div>
      {save.state !== "idle" && (
        <div
          role={failed ? "alert" : "status"}
          className={cn("border-t border-line px-3 py-1.5 text-sm", failed ? "text-danger" : save.state === "saved" ? "text-success" : "text-ink-secondary")}
        >
          {save.state === "saving" ? t("attach.downloading") : save.state === "saved" ? t("attach.downloaded") : saveFailureText(save)}
          {failed && save.outsideWorkspace && (
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5">
              <OutsideWorkspaceFile filePath={file.path} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
