import { fromMarkdown } from "mdast-util-from-markdown";
import { parseGithubUrl, type GithubRef } from "./github-refs";

/** A web link that stands on a line of its own in a message. Read from the text only: nothing is fetched. */
export type LinkPreview = {
  url: string;
  /** The words the author gave the link, when they are more than the address itself. */
  label?: string;
  github: GithubRef | null;
};

export const LINK_PREVIEW_LIMIT = 3;

type Node = { type: string; value?: string; url?: string; children?: Node[] };
type Piece = { link: Node } | { text: string } | "other";

const BARE_URL = /^https?:\/\/\S+$/i;
const NO_LINKS: LinkPreview[] = [];

function webUrl(value: string | undefined): string | null {
  if (!value || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? value : null;
  } catch {
    return null;
  }
}

function plainText(node: Node): string | null {
  if (node.type === "text" || node.type === "inlineCode") return node.value ?? "";
  if (node.type === "image" || node.type === "imageReference" || !node.children) return null;
  let text = "";
  for (const child of node.children) {
    const part = plainText(child);
    if (part === null) return null;
    text += part;
  }
  return text;
}

function lines(paragraph: Node): Piece[][] {
  const result: Piece[][] = [[]];
  for (const child of paragraph.children ?? []) {
    if (child.type === "break") result.push([]);
    else if (child.type === "link") result.at(-1)!.push({ link: child });
    else if (child.type === "text") {
      (child.value ?? "").split("\n").forEach((text, index) => {
        if (index) result.push([]);
        if (text.trim()) result.at(-1)!.push({ text: text.trim() });
      });
    } else result.at(-1)!.push("other");
  }
  return result;
}

function preview(line: Piece[]): LinkPreview | null {
  const only = line.length === 1 ? line[0]! : null;
  if (!only || only === "other") return null;
  if ("text" in only) {
    const url = webUrl(BARE_URL.test(only.text) ? only.text.replace(/[.,;:!?]+$/, "") : undefined);
    return url ? { url, github: parseGithubUrl(url) } : null;
  }
  const url = webUrl(only.link.url);
  const label = plainText(only.link)?.trim();
  if (!url || label === undefined) return null;
  const named = label && label !== url && label !== url.replace(/^https?:\/\//i, "");
  return { url, ...(named ? { label } : {}), github: parseGithubUrl(url) };
}

export function collectLinkPreviews(text: string, limit = LINK_PREVIEW_LIMIT): LinkPreview[] {
  if (!/https?:\/\//i.test(text)) return NO_LINKS;
  const found: LinkPreview[] = [];
  const seen = new Set<string>();
  const pending: Node[] = [fromMarkdown(text)];
  while (pending.length && found.length < limit) {
    const node = pending.pop()!;
    if (node.type === "paragraph") {
      for (const line of lines(node)) {
        const link = preview(line);
        if (!link || seen.has(link.url) || found.length >= limit) continue;
        seen.add(link.url);
        found.push(link);
      }
    } else if (node.children) pending.push(...[...node.children].reverse());
  }
  return found;
}
