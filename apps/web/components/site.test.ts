import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOG, COMPARE_PAGES, compareJsonLd, pageMetadata, POSTS, postBySlug, postJsonLd, postPath, SITE_URL } from "./site";

const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const llms = readFileSync(new URL("../public/llms.txt", import.meta.url), "utf8");

describe("blog pages", () => {
  it("keeps the canonical out of the shared layout, so no page points Google at another", () => {
    expect(layout).not.toMatch(/canonical/);
  });

  it("gives each page its own canonical and Open Graph URL", () => {
    const meta = pageMetadata({ title: "t", description: "d", path: "/blog/x" });
    expect(meta.alternates.canonical).toBe("/blog/x");
    expect(meta.openGraph.url).toBe("/blog/x");
  });

  it("lists the blog and every post in the sitemap with the post's last change", () => {
    expect(sitemap).toContain(`<loc>${SITE_URL}${BLOG.path}</loc>`);
    for (const post of POSTS) {
      expect(sitemap).toMatch(new RegExp(`<loc>${SITE_URL}${postPath(post)}</loc>\\s*<lastmod>${post.modified}</lastmod>`));
    }
  });

  it("describes each post as a BlogPosting by Openpals with a breadcrumb", () => {
    for (const post of POSTS) {
      const [article, crumbs] = postJsonLd(post);
      expect(article).toMatchObject({
        "@type": "BlogPosting",
        datePublished: post.published,
        dateModified: post.modified,
        author: { "@type": "Organization", name: "Openpals" },
        publisher: { "@type": "Organization", name: "Openpals" },
      });
      expect(crumbs["@type"]).toBe("BreadcrumbList");
    }
  });
});

describe("compare pages", () => {
  it("lists every compare page in the sitemap with its last change", () => {
    for (const page of COMPARE_PAGES) {
      expect(sitemap).toMatch(new RegExp(`<loc>${SITE_URL}${page.path}</loc>\\s*<lastmod>${page.modified}</lastmod>`));
    }
  });

  it("describes each compare page as a WebPage by Openpals with a breadcrumb from Home", () => {
    for (const page of COMPARE_PAGES) {
      const [webPage, crumbs] = compareJsonLd(page);
      expect(webPage).toMatchObject({
        "@type": "WebPage",
        name: page.heading,
        description: page.description,
        url: `${SITE_URL}${page.path}`,
        inLanguage: "en",
        datePublished: page.published,
        dateModified: page.modified,
        publisher: { "@type": "Organization", name: "Openpals" },
      });
      expect(crumbs).toMatchObject({
        "@type": "BreadcrumbList",
        itemListElement: [
          { position: 1, name: "Home", item: `${SITE_URL}/` },
          { position: 2, name: page.heading, item: `${SITE_URL}${page.path}` },
        ],
      });
    }
  });
});

describe("llms.txt", () => {
  it("links the guide and every compare page", () => {
    expect(llms).toMatch(/^# Openpals\n/);
    expect(llms).toContain(`(${SITE_URL}${postPath(postBySlug("run-claude-code-on-a-schedule"))})`);
    for (const page of COMPARE_PAGES) expect(llms).toContain(`(${SITE_URL}${page.path})`);
  });
});
