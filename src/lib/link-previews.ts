import { fromMarkdown } from "mdast-util-from-markdown";
import { parseGithubUrl, type GithubRef } from "./github-refs";

/** The one web link a message consists of. Read from the text only: nothing is fetched. */
export type LinkPreview = {
  url: string;
  /** The words the author gave the link, when they are more than the address itself. */
  label?: string;
  github: GithubRef | null;
};

type Node = { type: string; value?: string; url?: string; children?: Node[] };

const BARE_URL = /^https?:\/\/\S+$/i;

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

/** The link of a message that is nothing else; null when it says anything more, or holds several links. */
export function soleLinkPreview(text: string): LinkPreview | null {
  const message = text.trim();
  if (!/^[[<h]/i.test(message) || !/https?:\/\//i.test(message) || message.includes("\n")) return null;
  if (BARE_URL.test(message)) {
    const url = webUrl(message.replace(/[.,;:!?]+$/, ""));
    return url ? { url, github: parseGithubUrl(url) } : null;
  }
  const blocks = (fromMarkdown(message) as Node).children ?? [];
  const only = blocks.length === 1 && blocks[0]!.type === "paragraph" && blocks[0]!.children?.length === 1 ? blocks[0]!.children[0]! : null;
  if (only?.type !== "link") return null;
  const url = webUrl(only.url);
  const label = plainText(only)?.trim();
  if (!url || label === undefined) return null;
  const named = label && label !== url && label !== url.replace(/^https?:\/\//i, "");
  return { url, ...(named ? { label } : {}), github: parseGithubUrl(url) };
}
