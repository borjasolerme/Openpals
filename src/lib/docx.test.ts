// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { convertDocx } from "./docx-convert";
import { docxPreviewDocument, sanitizeDocxHtml } from "./docx-html";
import { claimInflatedSize, paragraph, tinyDocx } from "@/testing/document-fixtures";

const HYPERLINK = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";
const IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
const PNG = "data:image/png;base64,iVBORw0KGgo=";

async function preview(docx: Uint8Array): Promise<string> {
  return sanitizeDocxHtml(await convertDocx(docx));
}

describe("convertDocx + sanitizeDocxHtml", () => {
  it("shows a document's headings, text and tables", async () => {
    const html = await preview(tinyDocx(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Quarterly report</w:t></w:r></w:p>${paragraph("Revenue grew.")}<w:tbl><w:tr><w:tc>${paragraph("Cell")}</w:tc></w:tr></w:tbl>`));
    expect(html).toContain("<h1>Quarterly report</h1>");
    expect(html).toContain("<p>Revenue grew.</p>");
    expect(html).toMatch(/<table>.*Cell.*<\/table>/);
  });

  it("keeps markup typed into the document as text", async () => {
    const html = await preview(tinyDocx(paragraph("&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;")));
    expect(html).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;</p>");
  });

  it("drops script links and never fetches a linked picture", async () => {
    const html = await preview(tinyDocx(
      '<w:p><w:hyperlink r:id="rLink"><w:r><w:t>click</w:t></w:r></w:hyperlink></w:p>'
      + '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:docPr id="1" name="p"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:link="rRemote"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>',
      `<Relationship Id="rLink" Type="${HYPERLINK}" Target="javascript:alert(1)" TargetMode="External"/><Relationship Id="rRemote" Type="${IMAGE}" Target="https://tracker.invalid/pixel.png" TargetMode="External"/>`,
    ));
    expect(html).toContain("click");
    expect(html).not.toMatch(/javascript:|tracker\.invalid|<img/);
  });

  it("refuses a document that would inflate past the memory budget, and one that is not a .docx", async () => {
    await expect(convertDocx(claimInflatedSize(tinyDocx(paragraph("x")), 0x7fffffff))).rejects.toMatchObject({ problem: "size" });
    await expect(convertDocx(new TextEncoder().encode("<html><script>alert(1)</script></html>"))).rejects.toMatchObject({ problem: "format" });
  });
});

describe("sanitizeDocxHtml", () => {
  it("removes scripts, handlers, styles, frames, forms and remote or vector pictures", () => {
    const html = sanitizeDocxHtml([
      "<p onclick=\"alert(1)\" style=\"background:url(https://x.invalid)\">Hi</p>",
      "<script>alert(1)</script><style>p{}</style><iframe src=\"https://x.invalid\"></iframe><form><input></form>",
      "<img src=x onerror=alert(1)><img src=\"https://x.invalid/a.png\"><img src=\"data:image/svg+xml;base64,PHN2Zz4=\">",
      "<a href=\"javascript:alert(1)\">a</a><a href=\" JaVaScRiPt:alert(1)\">b</a><a href=\"data:text/html,x\">c</a>",
      "<svg><a href=\"https://x.invalid\"></a></svg><math></math><object data=\"x\"></object><link rel=stylesheet href=\"https://x.invalid\">",
    ].join(""));
    expect(html).not.toMatch(/onclick|onerror|style|script|iframe|form|input|svg|math|object|link|x\.invalid|javascript|data:text|<img/i);
    expect(html).toContain("<p>Hi</p>");
  });

  it("keeps embedded raster pictures and safe links, and in-page links stay in the frame", () => {
    const html = sanitizeDocxHtml(`<img src="${PNG}" alt="chart"><a href="https://example.com/">web</a><a href="mailto:a@example.com">mail</a><a href="#docx-footnote-1">1</a>`);
    expect(html).toContain(`<img src="${PNG}" alt="chart">`);
    expect(html).toContain('<a href="https://example.com/">web</a>');
    expect(html).toContain('<a href="mailto:a@example.com">mail</a>');
    expect(html).toContain('<a href="#docx-footnote-1" target="_self">1</a>');
  });
});

describe("docxPreviewDocument", () => {
  const palette = { background: "rgb(14, 14, 14)", text: "rgb(245, 245, 245)", muted: "gray", link: "rgb(127, 192, 255)", border: "rgb(56, 56, 56)", fill: "rgb(27, 27, 27)", found: "rgb(242, 164, 42)" };

  it("opens with a policy that fetches nothing and allows no script, before the document", () => {
    const doc = docxPreviewDocument("<p>Hi</p>", palette);
    const policy = doc.match(/^<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toMatch(/script-src|connect-src|https?:/);
    expect(doc).toContain('<base target="_blank">');
    expect(doc).toContain("background:rgb(14, 14, 14)");
    expect(doc.endsWith("<p>Hi</p>")).toBe(true);
  });

  it("colours what Find matched from the theme, since the frame cannot read the app's stylesheet", () => {
    const doc = docxPreviewDocument("<p>Hi</p>", palette);
    expect(doc).toContain("::highlight(file-find){background-color:color-mix(in srgb,rgb(242, 164, 42) 35%,transparent)}");
    expect(doc).toContain("::highlight(file-find-active){");
  });

  it("never writes a palette value that could break out of its rule", () => {
    const doc = docxPreviewDocument("", { ...palette, background: "red}body{background:url(https://x.invalid)}</style><script>" });
    expect(doc).not.toMatch(/x\.invalid|<script/);
    expect(doc).toContain("background:Canvas");
  });
});
