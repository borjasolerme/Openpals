import { useState } from "react";
import { ArrowUpRight, Github, Globe, ImageOff } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { LinkPreview } from "@/lib/link-previews";
import { linkFacts } from "./LinkHoverCard";

const DETAIL = "block truncate text-base text-ink-secondary [unicode-bidi:isolate]";

/**
 * Security: a picture from another site loads only after the person asks for it, over https, without a referrer.
 * Its Load button is why the card is not one anchor: a button cannot sit inside a link.
 */
function LinkMedia({ src, alt }: { src: string; alt: string }) {
  const [allowed, setAllowed] = useState(false);
  if (!/^https:\/\//i.test(src)) return null;
  return (
    <div data-link-media="" className="aspect-video w-full overflow-hidden bg-inset">
      {allowed ? (
        <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} className="size-full object-cover" />
      ) : (
        <button
          type="button"
          aria-label={`${t("attach.loadImage")}: ${alt}`}
          onClick={() => setAllowed(true)}
          className="flex size-full flex-col items-center justify-center gap-1 px-3 text-center text-sm text-ink-secondary transition-colors hover:bg-fill hover:text-ink focus-visible:outline-none focus-visible:inset-ring-2 focus-visible:inset-ring-focus"
        >
          <ImageOff size={18} aria-hidden="true" className="shrink-0" />
          <span>{t("attach.externalHidden")}</span>
          <span className="font-medium text-ink underline decoration-ink/30 underline-offset-2">{t("attach.loadImage")}</span>
        </button>
      )}
    </div>
  );
}

export function LinkCard({ link, image, className }: { link: LinkPreview; image?: string; className?: string }) {
  const facts = linkFacts(link.url, link.github);
  const title = link.label ?? facts.title;
  const Source = link.github ? Github : Globe;
  return (
    <div data-link-card="" className={cn("chat-card w-80 max-w-full overflow-hidden text-start", className)}>
      {image && <LinkMedia src={image} alt={title} />}
      <div className="p-1">
        <a
          href={link.url}
          target="_blank"
          rel="noreferrer"
          title={link.url}
          className="group/link flex min-h-14 items-center gap-3 rounded-3xl px-2 py-1.5 no-underline transition-colors hover:bg-fill-subtle"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-inset text-ink-secondary">
            <Source size={18} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span dir="auto" className="block truncate text-lg font-medium leading-5 text-ink">{title}</span>
            {facts.description && <span dir="ltr" className={DETAIL}>{facts.description}</span>}
            {title !== facts.host && <span dir="ltr" className={cn(DETAIL, "text-ink-tertiary")}>{facts.host}</span>}
          </span>
          <ArrowUpRight size={15} aria-hidden="true" className="me-1 shrink-0 text-ink-tertiary transition-colors group-hover/link:text-ink rtl:-scale-x-100" />
        </a>
      </div>
    </div>
  );
}

export function LinkCards({ links, className }: { links: readonly LinkPreview[]; className?: string }) {
  if (!links.length) return null;
  return (
    <ul aria-label={t("links.cards")} className={cn("m-0 flex max-w-full list-none flex-wrap items-start gap-2 p-0 whitespace-normal", className)}>
      {links.map((link) => <li key={link.url} className="min-w-0 max-w-full"><LinkCard link={link} /></li>)}
    </ul>
  );
}
