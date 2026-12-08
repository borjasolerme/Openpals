import { useLayoutEffect, useMemo, useRef, type ClipboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { cleanEmailHtml, parseEmailHtml, textParts, type EmailNode, type EmailTag } from "@/lib/email-html";

const LINK = "text-accent-text underline underline-offset-2 hover:opacity-80";

/** The look of each kept tag, shared by the shown body and the editor. */
export const EMAIL_BODY_STYLE = cn(
  "[&_p]:my-0 [&_p+p]:mt-3 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:ps-5 [&_li]:my-0.5",
  "[&_b]:font-semibold [&_strong]:font-semibold [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold",
  "[&_blockquote]:border-s-2 [&_blockquote]:border-hairline [&_blockquote]:ps-3 [&_blockquote]:text-ink-secondary",
  "[&_pre]:whitespace-pre-wrap [&_code]:font-mono [&_code]:text-base",
  "[&_a]:text-accent-text [&_a]:underline [&_a]:underline-offset-2",
);

function Link({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>{children}</a>;
}

function nodesView(nodes: readonly EmailNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.kind === "text") return node.text;
    if (node.kind === "break") return <br key={index} />;
    if (node.tag === "a" && node.href) return <Link key={index} href={node.href}>{nodesView(node.children)}</Link>;
    const Tag: EmailTag = node.tag;
    return <Tag key={index}>{nodesView(node.children)}</Tag>;
  });
}

export function EmailHtmlView({ html }: { html: string }) {
  const nodes = useMemo(() => parseEmailHtml(html), [html]);
  return <>{nodesView(nodes)}</>;
}

export function EmailTextView({ text }: { text: string }) {
  return <>{textParts(text).map((part, index) => part.href ? <Link key={index} href={part.href}>{part.text}</Link> : part.text)}</>;
}

function pastePlain(event: ClipboardEvent<HTMLDivElement>) {
  event.preventDefault();
  const selection = window.getSelection();
  const text = event.clipboardData.getData("text/plain");
  if (!selection?.rangeCount || !text) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const lines = text.split(/\r?\n/);
  const pasted = document.createDocumentFragment();
  lines.forEach((line, index) => {
    if (index > 0) pasted.append(document.createElement("br"));
    if (line) pasted.append(document.createTextNode(line));
  });
  const end = pasted.lastChild;
  range.insertNode(pasted);
  if (end) {
    range.setStartAfter(end);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  event.currentTarget.dispatchEvent(new Event("input", { bubbles: true }));
}

/** A formatted email body edited in place; it reports its HTML as the person types. */
export function EmailHtmlEditor({ id, label, html, disabled, className, onChange }: {
  id: string;
  label: string;
  html: string;
  disabled: boolean;
  className?: string;
  onChange: (html: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(html);
  useLayoutEffect(() => {
    // Our own serializer's output: only kept tags, escaped text and checked links.
    if (box.current) box.current.innerHTML = cleanEmailHtml(first.current);
  }, []);
  return (
    <div
      id={id}
      ref={box}
      role="textbox"
      aria-label={label}
      aria-multiline="true"
      dir="auto"
      contentEditable={!disabled}
      suppressContentEditableWarning
      onInput={(event) => onChange(event.currentTarget.innerHTML)}
      onPaste={pastePlain}
      className={cn(EMAIL_BODY_STYLE, className)}
    />
  );
}
