import type { EmailDraftCardData } from "../../shared/email-draft";

/** "Ada Lovelace" from "Ada Lovelace <ada@example.com>", the address itself otherwise. */
export function recipientName(entry: string): string {
  const named = /^\s*"?([^"<]+?)"?\s*<[^<>]+>\s*$/.exec(entry)?.[1]?.trim();
  return named || entry.trim();
}

/** Who the card names in its title: the first recipient, and how many others. */
export function draftAudience(card: Pick<EmailDraftCardData, "to">): { name: string; others: number } | null {
  const [first, ...rest] = card.to;
  return first ? { name: recipientName(first), others: rest.length } : null;
}

const BLOCK_END = /<\/(p|div|li|h[1-6]|tr|blockquote)>|<br\s*\/?>/gi;

/** What an HTML body reads as, for showing it on the card. */
export function bodyText(card: Pick<EmailDraftCardData, "body" | "html">): string {
  if (!card.html) return card.body;
  const marked = card.body.replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, "").replace(BLOCK_END, "\n");
  const plain = marked.replace(/<[^>]+>/g, "");
  const decoded = typeof DOMParser === "function"
    ? new DOMParser().parseFromString(`<!doctype html><body>${plain.replace(/</g, "&lt;")}`, "text/html").body.textContent ?? plain
    : plain.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  return decoded.replace(/\n{3,}/g, "\n\n").trim();
}

/** The person's typed recipients line, as the list the server takes. */
export function typedAddresses(line: string): string[] {
  return line.split(/[,;\n]/).map((one) => one.trim()).filter(Boolean);
}
