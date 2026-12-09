export const APP_NAME = "Openpals";
export const APP_REPOSITORY = "https://github.com/borjasolerme/Openpals";
export const DOCS_URL = `${APP_REPOSITORY}/tree/main/docs`;
export const HELP_CENTER_URL = DOCS_URL;
export const APPROVAL_LEVELS_URL = `${APP_REPOSITORY}/blob/main/docs/approval-levels.md`;
export const FEEDBACK_URL = `${APP_REPOSITORY}/issues`;
export const RELEASES_URL = `${APP_REPOSITORY}/releases`;
export const LICENSE_URL = `${APP_REPOSITORY}/blob/main/LICENSE`;

export function appVersion(): string {
  return typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
}

const PLATFORM_NAMES: Record<string, string> = {
  darwin: "macOS",
  win32: "Windows",
  linux: "Linux",
};

export function platformLabel(platform?: string): string | null {
  return (platform && PLATFORM_NAMES[platform]) ?? null;
}

export async function openExternalLink(url: string): Promise<void> {
  if (window.ogb?.openExternal) {
    await window.ogb.openExternal(url);
    return;
  }
  // Security: in a browser nothing else checks the link, so it opens only as the desktop app would open it.
  const safe = browserLink(url);
  if (safe) window.open(safe, "_blank", "noopener,noreferrer");
}

/** A link this page may open: a web address (a path resolves against the page, as `window.open` would) or an email
 * draft, never `javascript:` or `data:`. */
function browserLink(url: string): string | null {
  if (/^\s*mailto:/i.test(url)) return url.trim();
  try {
    const resolved = new URL(url, window.location?.href);
    return resolved.protocol === "http:" || resolved.protocol === "https:" ? resolved.href : null;
  } catch {
    return null;
  }
}

