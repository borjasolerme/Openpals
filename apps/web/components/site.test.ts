import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOG, pageMetadata, POSTS, postJsonLd, postPath, SITE_URL } from "./site";

const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");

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
