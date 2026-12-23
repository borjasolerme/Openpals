export const SITE_URL = "https://openpals.si";
export const SITE_NAME = "Openpals";
export const PREVIEW = { url: "/preview.png", width: 1200, height: 630, alt: "Openpals. Your own bots on the Claude and ChatGPT you already pay for." };

export interface BlogPost {
  slug: string;
  /** The `<title>`; `heading` is the H1. */
  title: string;
  heading: string;
  description: string;
  published: string;
  modified: string;
}

export const BLOG = {
  path: "/blog",
  title: "Openpals Blog | Guides for running your own AI bots",
  description: "Practical guides to schedule, host and check AI bots that run on the Claude Code or Codex plan you already have.",
};

export const POSTS: BlogPost[] = [
  {
    slug: "run-claude-code-on-a-schedule",
    title: "How to run Claude Code on a schedule | Openpals",
    heading: "How to run Claude Code on a schedule",
    description: "Compare cloud tasks, desktop tasks and /loop, see what happens when your Mac sleeps, and set up a scheduled bot in Openpals.",
    published: "2026-12-23",
    modified: "2026-12-23",
  },
];

export const postPath = (post: BlogPost) => `${BLOG.path}/${post.slug}`;

export function postBySlug(slug: string): BlogPost {
  const post = POSTS.find((candidate) => candidate.slug === slug);
  if (!post) throw new Error(`No blog post ${slug}`);
  return post;
}

/** A page's own canonical, Open Graph and Twitter tags. Open Graph and Twitter replace the layout's whole objects. */
export function pageMetadata({ title, description, path, article }: { title: string; description: string; path: string; article?: BlogPost }) {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      images: [PREVIEW],
      ...(article
        ? { type: "article", publishedTime: article.published, modifiedTime: article.modified }
        : { type: "website" }),
    },
    twitter: { card: "summary_large_image", title, description, images: [PREVIEW] },
  };
}

const organization = { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/`, logo: `${SITE_URL}/icon.svg` };

export function postJsonLd(post: BlogPost) {
  const url = `${SITE_URL}${postPath(post)}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.heading,
      description: post.description,
      url,
      mainEntityOfPage: url,
      image: `${SITE_URL}${PREVIEW.url}`,
      datePublished: post.published,
      dateModified: post.modified,
      inLanguage: "en",
      author: organization,
      publisher: organization,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}${BLOG.path}` },
        { "@type": "ListItem", position: 3, name: post.heading, item: url },
      ],
    },
  ];
}

/** JSON for an inline `<script>`: `<` is escaped so no text in it can close the tag. */
export const inlineJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
