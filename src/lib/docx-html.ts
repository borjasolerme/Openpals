import { HTML_PREVIEW_CSP } from "@/components/HtmlFilePreview";
import { FIND_ACTIVE_HIGHLIGHT, FIND_HIGHLIGHT } from "./find-in-dom";

const ALLOWED_TAGS = new Set([
  "a", "b", "blockquote", "br", "caption", "code", "col", "colgroup", "dd", "div", "dl", "dt", "em", "h1", "h2", "h3", "h4",
  "h5", "h6", "hr", "i", "img", "li", "ol", "p", "pre", "s", "small", "span", "strong", "sub", "sup", "table", "tbody", "td",
  "tfoot", "th", "thead", "tr", "u", "ul",
]);
const RASTER_DATA_URI = /^data:image\/(?:png|jpeg|gif|bmp|webp);base64,[a-z0-9+/=]*$/i;
const SAFE_HREF = /^(?:https?:|mailto:|#)/i;
const SPAN = /^[1-9]\d{0,2}$/;
const ID = /^[\w-]{1,100}$/;

function allowedAttribute(tag: string, name: string, value: string): string | null {
  switch (name) {
    case "href": return tag === "a" && SAFE_HREF.test(value.trim()) ? value.trim() : null;
    case "src": return tag === "img" && RASTER_DATA_URI.test(value.trim()) ? value.trim() : null;
    case "alt": return tag === "img" ? value : null;
    case "colspan": case "rowspan": return (tag === "td" || tag === "th") && SPAN.test(value) ? value : null;
    case "id": return ID.test(value) ? value : null;
    default: return null;
  }
}

function copyAllowed(source: Node, target: Element, document: Document): void {
  for (const child of source.childNodes) {
    if (child.nodeType === 3) {
      target.append(document.createTextNode(child.textContent ?? ""));
      continue;
    }
    if (child.nodeType !== 1) continue;
    const element = child as Element;
    const tag = element.localName;
    if (element.namespaceURI !== "http://www.w3.org/1999/xhtml" || !ALLOWED_TAGS.has(tag)) continue;
    const copy = document.createElement(tag);
    for (const attribute of element.attributes) {
      const value = allowedAttribute(tag, attribute.name, attribute.value);
      if (value !== null) copy.setAttribute(attribute.name, value);
    }
    if (tag === "img" && !copy.hasAttribute("src")) continue;
    // An in-page link (a footnote) scrolls the frame; every other link meets the frame's blocked popup.
    if (tag === "a" && copy.getAttribute("href")?.startsWith("#")) copy.setAttribute("target", "_self");
    copyAllowed(element, copy, document);
    target.append(copy);
  }
}

/** Security: a .docx is untrusted. The HTML is parsed inert and rebuilt from an allowlist: only document structure,
 * http(s)/mailto/in-page links and embedded raster pictures survive, and any other element is dropped with its
 * content, so no script, style, event handler, form, frame or remote resource can reach the page. */
export function sanitizeDocxHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html");
  const output = document.implementation.createHTMLDocument("");
  const root = output.createElement("div");
  copyAllowed(parsed.body, root, output);
  return root.innerHTML;
}

export interface DocxPalette { background: string; text: string; muted: string; link: string; border: string; fill: string; found: string }

const CSS_COLOR = /^[#a-z0-9(),.%\s/-]+$/i;

function paletteColor(value: string, fallback: string): string {
  return CSS_COLOR.test(value) ? value : fallback;
}

/** The frame cannot read the app's stylesheet, so the theme's resolved colours are written into it. */
export function docxPreviewDocument(html: string, palette: DocxPalette): string {
  const background = paletteColor(palette.background, "Canvas");
  const text = paletteColor(palette.text, "CanvasText");
  const muted = paletteColor(palette.muted, "GrayText");
  const link = paletteColor(palette.link, "LinkText");
  const border = paletteColor(palette.border, "GrayText");
  const fill = paletteColor(palette.fill, "Canvas");
  const found = paletteColor(palette.found, "Mark");
  const css = `:root{color-scheme:light dark;background:${background};color:${text}}`
    + "body{margin:0 auto;padding:32px 40px;max-width:760px;font:15px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif;overflow-wrap:anywhere}"
    + `a{color:${link}}img{max-width:100%;height:auto}h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.4em 0 .5em}`
    + `table{border-collapse:collapse;margin:1em 0;max-width:100%}td,th{border:1px solid ${border};padding:4px 8px;vertical-align:top}`
    + `th{background:${fill}}blockquote{margin:1em 0;padding-left:1em;border-left:3px solid ${border};color:${muted}}`
    + `pre,code{background:${fill};border-radius:4px}pre{padding:8px;overflow:auto}hr{border:0;border-top:1px solid ${border}}`
    + `::highlight(${FIND_HIGHLIGHT}){background-color:color-mix(in srgb,${found} 35%,transparent)}`
    + `::highlight(${FIND_ACTIVE_HIGHLIGHT}){background-color:color-mix(in srgb,${found} 60%,transparent)}`;
  return `<meta http-equiv="Content-Security-Policy" content="${HTML_PREVIEW_CSP}"><meta charset="utf-8"><base target="_blank"><style>${css}</style>${html}`;
}
