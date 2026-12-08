// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { cleanEmailHtml, editableEmailHtml, parseEmailHtml, safeHref, textParts } from "./email-html";

describe("email HTML", () => {
  it("keeps lists, links and emphasis, and nothing that runs or styles", () => {
    const html = `<div style="color:red" onclick="x()"><p>Hi <b>Ivan</b>,</p><ul><li>SkyAlps</li><li>deck: <a href="https://drive.google.com/file/d/1" onmouseover="x()">drive</a></li></ul><script>alert(1)</script><style>p{}</style><font>plain</font><br></div>`;
    expect(cleanEmailHtml(html)).toBe(`<div><p>Hi <b>Ivan</b>,</p><ul><li>SkyAlps</li><li>deck: <a href="https://drive.google.com/file/d/1">drive</a></li></ul>plain<br></div>`);
  });

  it("drops links that are not web or mail addresses but keeps their text", () => {
    expect(cleanEmailHtml(`<a href="javascript:alert(1)">click</a> <a href="mailto:ada@example.com">mail</a>`)).toBe(`click <a href="mailto:ada@example.com">mail</a>`);
    expect(safeHref(" data:text/html,x")).toBeUndefined();
  });

  it("escapes text and link addresses when writing HTML back", () => {
    expect(cleanEmailHtml(`<p>a &lt;b&gt; &amp; c</p><a href="https://x.test/?a=1&amp;b=&quot;2&quot;">x</a>`)).toBe(`<p>a &lt;b&gt; &amp; c</p><a href="https://x.test/?a=1&amp;b=&quot;2&quot;">x</a>`);
    expect(parseEmailHtml("<h5>Title</h5>")).toEqual([{ kind: "element", tag: "h3", children: [{ kind: "text", text: "Title" }] }]);
  });

  it("leaves bodies with pictures or tables to Gmail", () => {
    expect(editableEmailHtml("<p>Hi</p><ul><li>x</li></ul>")).toBe(true);
    expect(editableEmailHtml(`<p>Hi</p><img src="https://x.test/a.png">`)).toBe(false);
    expect(editableEmailHtml("<table><tr><td>x</td></tr></table>")).toBe(false);
  });

  it("finds web addresses in plain text without the punctuation after them", () => {
    expect(textParts("deck: https://drive.google.com/file/d/1. Thanks")).toEqual([
      { text: "deck: " }, { text: "https://drive.google.com/file/d/1", href: "https://drive.google.com/file/d/1" }, { text: ". Thanks" },
    ]);
    expect(textParts("no links")).toEqual([{ text: "no links" }]);
  });
});
