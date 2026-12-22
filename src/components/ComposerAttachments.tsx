import { useState, type ReactNode } from "react";
import { LoaderCircle, MessageSquareText, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { attachmentImageUrl, formatSize, type Attachment, type PasteAttachment } from "@/lib/composer-attachments";
import type { CitationAttachment } from "@/lib/citations";
import { isFileComment } from "@/lib/file-quote";
import { AttachmentPreviewDialog, previewImage, type PreviewImage } from "./AttachmentPreview";
import { CitationBadge } from "./CitationUI";
import { moveItem, sameNameNumbers, useReorder } from "./composer-reorder";
import { FileThumbnail, fileCardDetail } from "./FileCard";
import { CommentsChip } from "./file-stage/CommentsChip";
import { fileKind } from "@/lib/file-kind";
import { IconButton } from "./ui/IconButton";

/** Electron 32 removed File.path — only the preload can name a file. */
export function pathForFile(file: File): string {
  return window.ogb?.getPathForFile?.(file) ?? "";
}

function attachmentName(attachment: Attachment): string {
  if (attachment.kind === "citation") return attachment.quote;
  return attachment.kind === "paste" ? t("composer.attachments.pasted") : attachment.name;
}

/** What a message will carry, in one row inside the composer that scrolls sideways and can be put in another order. */
export function ComposerAttachments({ items: all, onRemove, onReorder, onChangeCitation, onDisplayInChatBox }: {
  items: Attachment[];
  onRemove: (id: string) => void;
  onReorder: (items: Attachment[]) => void;
  onChangeCitation: (citation: CitationAttachment) => void;
  onDisplayInChatBox: (attachment: PasteAttachment) => void;
}) {
  const [preview, setPreview] = useState<PreviewImage | null>(null);
  const [moved, setMoved] = useState("");
  const comments = all.filter(isFileComment);
  const items = all.filter((item) => !isFileComment(item));
  const names = items.map(attachmentName);
  const numbers = sameNameNumbers(names);
  const { listRef, dragging, itemProps, itemStyle } = useReorder(items.length, (from, to) => {
    setMoved(t("composer.attachments.moved", { name: names[from]!, position: to + 1, count: items.length }));
    onReorder([...moveItem(items, from, to), ...comments]);
  });
  if (!all.length) return null;
  return (
    <>
      <ul
        ref={listRef}
        aria-label={t("attach.gallery")}
        data-composer-attachments
        className="flex items-center gap-2 overflow-x-auto overscroll-x-contain pb-2.5 [scrollbar-width:none]"
      >
        {items.map((item, index) => {
          const number = numbers[index];
          const name = number ? `${names[index]} (${number})` : names[index]!;
          return (
            <li
              key={item.id}
              aria-keyshortcuts={items.length > 1 ? "Alt+ArrowLeft Alt+ArrowRight Alt+Home Alt+End" : undefined}
              {...itemProps(index)}
              style={itemStyle(index)}
              className={cn(
                "group relative shrink-0 select-none",
                item.kind !== "citation" && "h-14 overflow-hidden rounded-menu-row bg-fill-subtle",
                item.kind === "image" && "w-14",
                (item.kind === "file" || item.kind === "paste") && "flex w-[calc(50%-4px)] min-w-55 max-w-88.5 items-center gap-2.5 ps-2.5 pe-7",
                dragging === index ? "z-[1] cursor-grabbing" : dragging !== null && "transition-transform duration-base ease-standard",
              )}
            >
              {item.kind === "citation" ? (
                <CitationBadge citation={item} onChange={onChangeCitation} onRemove={() => onRemove(item.id)} />
              ) : item.kind === "image" ? (
                <button
                  type="button"
                  onClick={() => {
                    const image = previewImage(item.path, item.name);
                    const src = image?.src ?? item.previewUrl;
                    if (src) setPreview(image ?? { src, name: item.name });
                  }}
                  disabled={!attachmentImageUrl(item.path) && !item.previewUrl}
                  aria-busy={item.uploading || undefined}
                  aria-label={t("composer.attachments.preview", { name })}
                  title={`${name} · ${formatSize(item.size)}`}
                  className="block size-full rounded-menu-row focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus disabled:cursor-default"
                >
                  <img
                    src={attachmentImageUrl(item.path) ?? item.previewUrl}
                    alt=""
                    draggable={false}
                    loading="eager"
                    fetchPriority="high"
                    className="size-full object-cover"
                  />
                  {item.uploading && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
                      <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                      <span className="sr-only">{t("composer.attachments.uploading")}</span>
                    </span>
                  )}
                </button>
              ) : item.kind === "paste" ? (
                <>
                  <CardText kind="text" title={item.text.slice(0, 4000)} name={item.text.trimStart().split("\n", 1)[0] || name}
                    detail={`${name} · ${t(item.lines === 1 ? "composer.attachments.lineOne" : "composer.attachments.lineMany", { count: item.lines })}`} />
                  <IconButton
                    size="sm"
                    data-no-drag
                    onClick={() => onDisplayInChatBox(item)}
                    label={t("composer.attachments.expand")}
                    className="shrink-0"
                    icon={<MessageSquareText size={14} aria-hidden="true" />}
                  />
                </>
              ) : (
                <CardText kind={fileKind(item.name)} title={item.path} name={name} detail={fileCardDetail(item.name, item.size)} />
              )}
              {item.kind !== "citation" && (
                <>
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-menu-row ring-[0.5px] ring-inset ring-line" />
                  <button
                    type="button"
                    data-no-drag
                    onClick={() => onRemove(item.id)}
                    aria-label={t("composer.attachments.remove", { name })}
                    title={t("composer.attachments.remove", { name })}
                    className="absolute end-0.5 top-0.5 flex size-5 items-center justify-center rounded-full bg-ink text-app opacity-0 transition-opacity duration-fast ease-out focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-focus group-hover:opacity-100 touch:opacity-100"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          );
        })}
        {comments.length > 0 && <li key="comments" className="shrink-0">
          <CommentsChip comments={comments} onRemove={(ids) => onReorder(all.filter(({ id }) => !ids.includes(id)))} />
        </li>}
      </ul>
      <span role="status" className="sr-only">{moved}</span>
      {preview && <AttachmentPreviewDialog image={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

function CardText({ kind, name, detail, title }: { kind: Parameters<typeof FileThumbnail>[0]["kind"]; name: ReactNode; detail: string; title: string }) {
  return (
    <span title={title} className="flex min-w-0 flex-1 items-center gap-2.5">
      <FileThumbnail kind={kind} className="h-9 w-auto" />
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-lg leading-5 text-ink">{name}</span>
        <span className="block truncate text-sm text-ink-secondary">{detail}</span>
      </span>
    </span>
  );
}
