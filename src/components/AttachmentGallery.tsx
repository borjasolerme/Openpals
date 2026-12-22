// Security: local files load only after an explicit action; a video near the screen reads its first frame. Both go
// through the server's exact-message file authorization.
import { useMemo, useState } from "react";
import { fromMarkdown } from "mdast-util-from-markdown";
import { attachmentBasename, type TranscriptFileAttachment, type TranscriptImageAttachment } from "@/lib/composer-attachments";
import { cn } from "@/lib/cn";
import { openFileStage } from "@/lib/file-stage";
import { t } from "@/lib/i18n";
import { collectLinkPreviews, type LinkPreview } from "@/lib/link-previews";
import { windowsPathDestinations } from "../../shared/markdown-windows-paths";
import { decodedLinkPath, localFilePath } from "./ChatMarkdown";
import {
  AttachmentPreviewDialog,
  previewImage,
  safeDownloadFilename,
  type MessageAttachmentContext,
  type PreviewImage,
} from "./AttachmentPreview";
import { FileCard } from "./FileCard";
import { LinkCards } from "./LinkCard";
import { AudioAttachment, VideoAttachment } from "./MessageMedia";
import { PictureRow } from "./PictureRow";
import { useRevealOriginalMenu } from "./RevealOriginalMenu";
import { Button } from "./ui/Button";

export interface GalleryFile extends TranscriptFileAttachment {
  linked?: boolean;
}

type MarkdownNode = {
  type: string;
  url?: string;
  identifier?: string;
  children?: MarkdownNode[];
};

export function fileIdentity(path: string): string {
  // Presentation deduplication only, never an authorization check.
  if (/^file:\/\//i.test(path)) return localFilePath(path) ?? path;
  return decodedLinkPath(path);
}

export function collectMessageFiles(text: string, existingPaths: readonly string[] = []): GalleryFile[] {
  const tree: MarkdownNode = fromMarkdown(text, { mdastExtensions: [windowsPathDestinations] });
  const definitions = new Map<string, string>();
  const links: MarkdownNode[] = [];
  const pending = [tree];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === "definition" && node.identifier && node.url && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    } else if (node.type === "link" || node.type === "linkReference") {
      if (!node.children?.some((child) => child.type === "image" || child.type === "imageReference")) links.push(node);
    }
    if (node.children) pending.push(...[...node.children].reverse());
  }
  const seen = new Set(existingPaths.map(fileIdentity));
  return links.flatMap((node) => {
    const href = node.url ?? (node.identifier ? definitions.get(node.identifier) : undefined);
    const path = localFilePath(href);
    if (!path || !href) return [];
    const identity = fileIdentity(href);
    if (seen.has(identity)) return [];
    seen.add(identity);
    // Security: send the authored spelling; the server owns the one decode at its authorization boundary.
    return [{ path: href, name: safeDownloadFilename(attachmentBasename(identity)), linked: true }];
  });
}

export function isVideoAttachment(path: string): boolean {
  return /\.(?:mp4|m4v|webm|mov)$/i.test(fileIdentity(path));
}

export function isAudioAttachment(path: string): boolean {
  return /\.(?:mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i.test(fileIdentity(path));
}

type MessageAttachmentEntry = { path: string; kind?: string; name?: string; source?: string };
/** A bot's attach-file copy path -> the original it was copied from, for the desktop app's Show in Finder / folder. */
export type AttachmentOriginals = Readonly<Record<string, string>>;
const originalOf = (originals: AttachmentOriginals | undefined, path: string) => originals && Object.hasOwn(originals, path) ? originals[path] : undefined;
const NO_GENERATED_ATTACHMENTS: readonly MessageAttachmentEntry[] = [];

export function splitMessageAttachments(attachments: readonly MessageAttachmentEntry[] = NO_GENERATED_ATTACHMENTS): { images: string[]; files: GalleryFile[]; originals: AttachmentOriginals } {
  const images: string[] = [];
  const files: GalleryFile[] = [];
  const originals: Record<string, string> = {};
  for (const attachment of attachments) {
    if (attachment.source && (attachment.kind === "file" || attachment.kind === "image")) originals[attachment.path] = attachment.source;
    if (attachment.kind === "file") files.push({ path: attachment.path, name: attachment.name || attachmentBasename(attachment.path), private: true });
    else if (attachment.kind === "image" || attachment.kind === undefined) images.push(attachment.path);
  }
  return { images, files, originals };
}

export function replyAttachmentGroup(text: string, attachments: readonly MessageAttachmentEntry[] = NO_GENERATED_ATTACHMENTS): {
  images: string[];
  files: GalleryFile[];
  delivered: Record<string, string>;
  originals: AttachmentOriginals;
  webLinks: LinkPreview[];
} {
  const attached = splitMessageAttachments(attachments);
  const links = collectMessageFiles(text);
  const linkedNames = new Set(links.map((link) => link.name));
  const delivered: Record<string, string> = {};
  const files: GalleryFile[] = [];
  const deliveredNames = new Map<string, number>();
  for (const file of attached.files) deliveredNames.set(file.name, (deliveredNames.get(file.name) ?? 0) + 1);
  for (const file of attached.files) {
    if (linkedNames.has(file.name) && deliveredNames.get(file.name) === 1) delivered[file.name] = file.path;
    else files.push(file);
  }
  const taken = new Set([...attached.images, ...attached.files.map((file) => file.path)].map(fileIdentity));
  for (const link of links) {
    if (Object.hasOwn(delivered, link.name) || taken.has(fileIdentity(link.path))) continue;
    if (isVideoAttachment(link.path) || isAudioAttachment(link.path)) files.push(link);
  }
  return { images: attached.images, files, delivered, originals: attached.originals, webLinks: collectLinkPreviews(text) };
}

export function MessageAttachmentGallery({ text, attachments = NO_GENERATED_ATTACHMENTS, message, eager, className }: {
  text: string;
  attachments?: readonly MessageAttachmentEntry[];
  message: MessageAttachmentContext;
  eager?: boolean;
  className?: string;
}) {
  const attached = useMemo(() => splitMessageAttachments(attachments), [attachments]);
  const files = useMemo(
    () => [...attached.files, ...collectMessageFiles(text, [...attached.images, ...attached.files.map((file) => file.path)])],
    [text, attached],
  );
  return <AttachmentGallery images={attached.images} files={files} originals={attached.originals} message={message} eager={eager} className={className} />;
}

type GalleryItem = { key: string; source?: string } & (
  | { kind: "image"; image: PreviewImage; path: string }
  | { kind: "video" | "audio" | "file"; file: GalleryFile }
);
type PictureItem = Extract<GalleryItem, { kind: "image" }>;
type FileItem = Exclude<GalleryItem, PictureItem>;

const FILE_LIMIT = 4;
const FILE_LIMIT_BENEATH = 6;
const NO_WEB_LINKS: readonly LinkPreview[] = [];

export function AttachmentGallery({ images: imagePaths = [], files = [], webLinks = NO_WEB_LINKS, originals, message, eager = false, beneath = false, align = "start", className }: {
  images?: Array<string | TranscriptImageAttachment>;
  files?: GalleryFile[];
  webLinks?: readonly LinkPreview[];
  originals?: AttachmentOriginals;
  message?: MessageAttachmentContext;
  eager?: boolean;
  beneath?: boolean;
  align?: "start" | "end";
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<PreviewImage | null>(null);
  const items = useMemo(() => {
    const seen = new Set<string>();
    const result: GalleryItem[] = [];
    for (const reference of imagePaths) {
      const path = typeof reference === "string" ? reference : reference.path;
      const key = fileIdentity(path);
      if (seen.has(key)) continue;
      seen.add(key);
      const image = typeof reference === "string" || reference.private
        ? previewImage(path, typeof reference === "string" ? undefined : reference.name)
        : null;
      const source = originalOf(originals, path);
      if (image) result.push({ key, source, kind: "image", image, path });
      else result.push({ key, source, kind: "file", file: typeof reference === "string" ? { path, name: attachmentBasename(path) } : reference });
    }
    for (const file of files) {
      const key = fileIdentity(file.path);
      if (seen.has(key)) continue;
      seen.add(key);
      const trusted = Boolean(message && (file.private || file.linked));
      result.push({ key, source: originalOf(originals, file.path), kind: trusted && isVideoAttachment(file.path) ? "video" : trusted && isAudioAttachment(file.path) ? "audio" : "file", file });
    }
    return result;
  }, [imagePaths, files, originals, message]);
  const reveal = useRevealOriginalMenu();
  const linkCards = <LinkCards links={webLinks} className="mt-2.5" />;
  if (!items.length) return linkCards;
  const pictures = items.filter((item): item is PictureItem => item.kind === "image");
  const others = items.filter((item): item is FileItem => item.kind !== "image");
  const limit = beneath ? FILE_LIMIT_BENEATH : FILE_LIMIT;
  const shown = expanded ? others : others.slice(0, limit);
  const open = ({ path, image }: PictureItem) => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const siblings = pictures.map((picture) => ({ path: picture.path, name: picture.image.name, src: picture.image.src }));
    if (!message || !openFileStage({ path, name: image.name, message }, opener, { pictures: siblings })) setSelected(image);
  };
  const drawFile = ({ kind, file }: FileItem) => {
    if (kind === "video" && message) return <VideoAttachment file={file} message={message} />;
    if (kind === "audio" && message) return <AudioAttachment file={file} message={message} />;
    return <FileCard file={file} linked={file.linked} message={message} />;
  };
  const end = align === "end";
  return (
    <>
      <section aria-label={items.length === 1 ? t("attach.gallerySingle") : t("attach.galleryCount", { count: items.length })}
        className={cn("flex max-w-full flex-col gap-1.5 whitespace-normal", beneath ? "mt-2.5" : "mb-1.5", end ? "items-end text-end" : "items-start text-start", className)}>
        {pictures.length > 0 && (
          <PictureRow pictures={pictures.map(({ key, image, source }) => ({ key, image, frameProps: reveal.targetProps(source) }))} onOpen={(index) => open(pictures[index]!)} eager={eager} align={align} />
        )}
        {shown.map((item) => (
          <span key={`${message?.threadId}:${message?.messageId}:${item.key}`} className="contents" {...reveal.targetProps(item.source)}>{drawFile(item)}</span>
        ))}
        {others.length > limit && (
          <Button variant="ghost" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            {expanded ? t("attach.showLess") : t("attach.moreCount", { count: others.length - limit })}
          </Button>
        )}
        {selected && <AttachmentPreviewDialog image={selected} onClose={() => setSelected(null)} />}
        {reveal.menu}
      </section>
      {linkCards}
    </>
  );
}
