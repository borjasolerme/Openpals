// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { collectLinkPreviews } from "@/lib/link-previews";
import { AttachmentGallery } from "./AttachmentGallery";
import { LinkCard, LinkCards } from "./LinkCard";

const first = (text: string) => collectLinkPreviews(text)[0]!;

describe("LinkCard", () => {
  it("shows the link's own words, its path and its host, and opens it in a new window", () => {
    const html = renderToStaticMarkup(createElement(LinkCard, { link: first("[How we ship](https://www.example.com/blog/how-we-ship)") }));
    expect(html).toContain("chat-card");
    expect(html).toContain('href="https://www.example.com/blog/how-we-ship"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain(">How we ship<");
    expect(html).toContain(">/blog/how-we-ship<");
    expect(html).toContain(">example.com<");
    expect(html).not.toContain("<img");
  });

  it("says the host once when the link has no words of its own", () => {
    const html = renderToStaticMarkup(createElement(LinkCard, { link: first("https://example.com/pricing") }));
    expect(html.match(/>example\.com</g)).toHaveLength(1);
    expect(html).toContain(">/pricing<");
  });

  it("names a GitHub pull request and its repository", () => {
    const html = renderToStaticMarkup(createElement(LinkCard, { link: first("https://github.com/acme/app/pull/42") }));
    expect(html).toContain(">Pull request #42<");
    expect(html).toContain(">acme/app<");
    expect(html).toContain(">github.com<");
  });

  it("lists the cards under a name", () => {
    const html = renderToStaticMarkup(createElement(LinkCards, { links: collectLinkPreviews("https://example.com/a\n\nhttps://example.com/b") }));
    expect(html).toContain('aria-label="Links in this message"');
    expect(html.match(/data-link-card/g)).toHaveLength(2);
    expect(renderToStaticMarkup(createElement(LinkCards, { links: [] }))).toBe("");
  });

  it("is drawn under a reply that has no attachment", () => {
    const html = renderToStaticMarkup(createElement(AttachmentGallery, { webLinks: collectLinkPreviews("https://example.com/a"), beneath: true }));
    expect(html.match(/data-link-card/g)).toHaveLength(1);
    expect(html).not.toContain("<section");
  });
});

describe("a link card's picture", () => {
  let host: HTMLDivElement | null = null;
  afterEach(() => { host?.remove(); host = null; });
  const mount = async (image: string) => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => { root.render(createElement(LinkCard, { link: first("[Report](https://example.com/report)"), image })); });
    return host;
  };

  it("keeps its place and loads only when asked", async () => {
    const element = await mount("https://images.example.com/cover.jpg");
    const media = element.querySelector<HTMLElement>("[data-link-media]")!;
    expect(media.className).toContain("aspect-video");
    expect(media.querySelector("img")).toBeNull();
    const load = media.querySelector<HTMLButtonElement>("button")!;
    expect(load.getAttribute("aria-label")).toBe("Load image: Report");
    expect(load.closest("a")).toBeNull();
    await act(async () => { load.click(); });
    const image = media.querySelector("img")!;
    expect(image.getAttribute("src")).toBe("https://images.example.com/cover.jpg");
    expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(image.getAttribute("alt")).toBe("Report");
  });

  it("is never asked for over plain http", async () => {
    const element = await mount("http://images.example.com/cover.jpg");
    expect(element.querySelector("[data-link-media]")).toBeNull();
  });
});
