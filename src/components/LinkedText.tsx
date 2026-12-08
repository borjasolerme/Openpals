import type { ReactNode } from "react";
import { textParts } from "@/lib/text-links";

export function WebLink({ href, children, focusable = true }: { href: string; children: ReactNode; focusable?: boolean }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" draggable={false} tabIndex={focusable ? undefined : -1}
    className="text-accent-text underline underline-offset-2 hover:opacity-80">{children}</a>;
}

export function LinkedText({ text, focusable }: { text: string; focusable?: boolean }) {
  return <>{textParts(text).map((part, index) => part.href ? <WebLink key={index} href={part.href} focusable={focusable}>{part.text}</WebLink> : part.text)}</>;
}
