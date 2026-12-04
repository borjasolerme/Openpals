import type { MessageAttachmentContext } from "./AttachmentPreview";
import { DocumentFileButton } from "./document-preview/DocumentFilePreview";
import { HtmlFileButton, isHtmlFile } from "./HtmlFilePreview";
import { TableFileButton } from "./TableFilePreview";
import { documentKind } from "@/lib/document-preview";

export function FilePreviewButton({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  if (isHtmlFile(name) || isHtmlFile(path)) return <HtmlFileButton path={path} name={name} message={message} />;
  const kind = documentKind(name) ?? documentKind(path);
  if (kind) return <DocumentFileButton path={path} name={name} message={message} kind={kind} />;
  return <TableFileButton path={path} name={name} message={message} />;
}
