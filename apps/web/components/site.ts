export const SITE_URL = "https://openpals.si";
export const SITE_NAME = "Openpals";
export const PREVIEW = { url: "/preview.png", width: 1200, height: 630, alt: "Openpals. Your own bots on your Claude and ChatGPT." };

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
    slug: "claude-code-notifications",
    title: "Claude Code notifications when it's done | Openpals",
    heading: "How to get Claude Code notifications when it's done or needs you",
    description: "One tested script that tells you when Claude Code finishes, waits for permission or stops with an error. For Mac, Linux, SSH and your phone.",
    published: "2027-01-01",
    modified: "2027-01-01",
  },
  {
    slug: "run-claude-code-24-7",
    title: "Run Claude Code 24/7 on a Mac mini or VPS | Openpals",
    heading: "How to run Claude Code 24/7 on a Mac mini or VPS",
    description: "Keep Claude Code running after a dropped connection, a crash or a reboot. A tested script for Linux and Mac, and the two things that still stop it.",
    published: "2026-12-31",
    modified: "2027-01-01",
  },
  {
    slug: "run-codex-on-a-schedule",
    title: "Run Codex on a schedule: cron, launchd, systemd | Openpals",
    heading: "How to run Codex on a schedule",
    description: "Run codex exec every morning with cron, launchd or systemd. A tested script, the errors we hit, and the same job with a bot that stays quiet on good days.",
    published: "2026-12-30",
    modified: "2026-12-30",
  },
  {
    slug: "move-claude-code-session-to-another-computer",
    title: "Move a Claude Code session to another computer | Openpals",
    heading: "How to move a Claude Code session to another computer",
    description: "Copy one .jsonl file into the right folder and resume it. Tested from Linux to a Mac and back, with a script that brings the session over SSH.",
    published: "2026-12-29",
    modified: "2026-12-31",
  },
  {
    slug: "run-claude-code-overnight",
    title: "How to run Claude Code overnight | Openpals",
    heading: "How to run Claude Code overnight",
    description: "Give Claude Code a list of tasks and read one report in the morning. A tested script with a time limit, a branch per task, and the same job in Openpals.",
    published: "2026-12-28",
    modified: "2027-01-01",
  },
  {
    slug: "make-codex-and-claude-code-work-together",
    title: "Make Codex and Claude Code work together | Openpals",
    heading: "How to make Codex and Claude Code work together",
    description: "Let Codex review what Claude Code writes, or the other way round. Two tested scripts, a rule that ends the loop, and the same job with two Openpals bots.",
    published: "2026-12-27",
    modified: "2026-12-30",
  },
  {
    slug: "resume-claude-code-after-limit-reset",
    title: "Resume Claude Code after a usage limit reset | Openpals",
    heading: "How to resume Claude Code after a usage limit reset",
    description: "Claude Code can wait for your usage limit and continue by itself. See when it does, what claude -p needs, and how to resume a run that already stopped.",
    published: "2026-12-26",
    modified: "2027-01-01",
  },
  {
    slug: "run-claude-code-from-a-webhook",
    title: "How to run Claude Code from a webhook | Openpals",
    heading: "How to run Claude Code from a webhook",
    description: "Start a fresh Claude Code run on your own machine when a webhook arrives. A tested script with signature checks and a queue, and the same job in Openpals.",
    published: "2026-12-25",
    modified: "2026-12-27",
  },
  {
    slug: "run-claude-code-only-when-something-changes",
    title: "Run Claude Code only when something changes | Openpals",
    heading: "Run Claude Code only when something changes",
    description: "Put a small check in front of Claude Code so quiet runs cost nothing. A tested cron script, and the same job set up from one message in Openpals.",
    published: "2026-12-24",
    modified: "2026-12-27",
  },
  {
    slug: "run-claude-code-on-a-schedule",
    title: "How to run Claude Code on a schedule | Openpals",
    heading: "How to run Claude Code on a schedule",
    description: "Compare cloud tasks, desktop tasks and /loop, see what happens when your Mac sleeps, and set up a scheduled bot in Openpals.",
    published: "2026-12-23",
    modified: "2027-01-01",
  },
];

export type ComparePage = Omit<BlogPost, "slug"> & { path: string; footerLabel: string };

export const COMPARE_PAGES: ComparePage[] = [
  {
    path: "/compare/openclaw",
    title: "OpenClaw alternative with its own chat app | Openpals",
    heading: "Openpals and OpenClaw compared",
    footerLabel: "Compared with OpenClaw",
    description:
      "Openpals and OpenClaw both run AI agents on your own computer. Compare chat apps, platforms, setup and Claude plans, and see when OpenClaw fits better.",
    published: "2026-12-23",
    modified: "2026-12-23",
  },
];

export function compareByPath(path: string): ComparePage {
  const page = COMPARE_PAGES.find((candidate) => candidate.path === path);
  if (!page) throw new Error(`No compare page ${path}`);
  return page;
}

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
    breadcrumbs([
      ["Blog", `${SITE_URL}${BLOG.path}`],
      [post.heading, url],
    ]),
  ];
}

export function compareJsonLd(page: ComparePage) {
  const url = `${SITE_URL}${page.path}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: page.heading,
      description: page.description,
      url,
      inLanguage: "en",
      datePublished: page.published,
      dateModified: page.modified,
      publisher: organization,
    },
    breadcrumbs([[page.heading, url]]),
  ];
}

function breadcrumbs(trail: Array<[name: string, url: string]>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [["Home", `${SITE_URL}/`], ...trail].map(([name, item], index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item,
    })),
  };
}

/** JSON for an inline `<script>`: `<` is escaped so no text in it can close the tag. */
export const inlineJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
