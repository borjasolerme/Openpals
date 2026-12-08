export type EmailTag =
  | "p" | "div" | "span" | "b" | "strong" | "i" | "em" | "u" | "s" | "ul" | "ol" | "li" | "a" | "blockquote" | "h1" | "h2" | "h3" | "pre" | "code";

export type EmailNode =
  | { kind: "text"; text: string }
  | { kind: "break" }
  | { kind: "element"; tag: EmailTag; href?: string; children: EmailNode[] };

const KEPT = new Set<string>(["p", "div", "span", "b", "strong", "i", "em", "u", "s", "ul", "ol", "li", "a", "blockquote", "h1", "h2", "h3", "pre", "code"]);
const RENAMED: Record<string, EmailTag> = { h4: "h3", h5: "h3", h6: "h3", tr: "div", strike: "s", del: "s", ins: "u" };
const DROPPED = new Set(["script", "style", "head", "title", "template", "iframe", "object", "embed", "noscript", "svg", "math", "form", "button", "input", "select", "textarea"]);
/** Parts of an email the card can't show or keep, so its text is changed in Gmail instead. */
const NOT_EDITABLE = /<(img|table|video|audio|picture|iframe|object|embed)\b/i;

/** The link an email may carry: web and mail addresses, never script or data. */
export function safeHref(raw: string | null | undefined): string | undefined {
  const href = raw?.trim();
  return href && /^(https?:|mailto:)/i.test(href) ? href : undefined;
}

function nodesOf(parent: Node): EmailNode[] {
  return Array.from(parent.childNodes).flatMap(nodeOf);
}

function nodeOf(node: Node): EmailNode[] {
  if (node.nodeType === 3) return node.textContent ? [{ kind: "text", text: node.textContent }] : [];
  if (node.nodeType !== 1) return [];
  const element = node as Element;
  const name = element.tagName.toLowerCase();
  if (DROPPED.has(name)) return [];
  if (name === "br") return [{ kind: "break" }];
  const children = nodesOf(element);
  const tag = RENAMED[name] ?? (KEPT.has(name) ? name as EmailTag : undefined);
  if (!tag) return children;
  if (tag !== "a") return [{ kind: "element", tag, children }];
  const href = safeHref(element.getAttribute("href"));
  return href ? [{ kind: "element", tag, href, children }] : children;
}

/** An HTML email body as the few kinds of nodes the card shows: text, lists, links, emphasis, breaks. */
export function parseEmailHtml(html: string): EmailNode[] {
  return nodesOf(new DOMParser().parseFromString(html, "text/html").body);
}

const escapeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, "&quot;");

export function emailHtml(nodes: readonly EmailNode[]): string {
  return nodes.map((node) => {
    if (node.kind === "text") return escapeText(node.text);
    if (node.kind === "break") return "<br>";
    const href = node.href ? ` href="${escapeAttribute(node.href)}"` : "";
    return `<${node.tag}${href}>${emailHtml(node.children)}</${node.tag}>`;
  }).join("");
}

/** Only the tags and links the card keeps, from anything an editor or a bot wrote. */
export function cleanEmailHtml(html: string): string {
  return emailHtml(parseEmailHtml(html));
}

/** Whether the card can change this HTML body without losing pictures or tables. */
export function editableEmailHtml(html: string): boolean {
  return !NOT_EDITABLE.test(html);
}

export type TextPart = { text: string; href?: string };

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"]+/gi;

/** Plain text split so its web addresses can be links. */
export function textParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const url = match[0].replace(/[.,;:!?)\]]+$/, "");
    const at = match.index;
    if (at > from) parts.push({ text: text.slice(from, at) });
    parts.push({ text: url, href: url });
    from = at + url.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
