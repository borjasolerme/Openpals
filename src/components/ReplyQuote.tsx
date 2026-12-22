import { File as FileIcon, Link, Reply, X } from "lucide-react";

import { cn } from "@/lib/cn";
import { splitTranscriptAttachments } from "@/lib/composer-attachments";
import { peerLine } from "@/lib/peer-message";
import { replyAuthor, replySnippet } from "@/lib/replies";
import { t } from "@/lib/i18n";
import { formatTime } from "@/state/store";
import type { Message } from "@/state/store-types";
import { previewImage } from "./AttachmentPreview";
import { QUOTE_MARGIN, type RowGap } from "./chat-bubble";
import { HoverCard } from "./LinkHoverCard";
import { IconButton } from "./ui/IconButton";

const excerptOf = (message: Message) => replySnippet(peerLine(message)?.body ?? message.text ?? "");

/** What stands before a quoted message's words: its first picture, or an icon for its file or link. */
function QuotedMedia({ message, small }: { message: Message; small: boolean }) {
  const sent = splitTranscriptAttachments(message.text ?? "");
  const picture = sent.images[0]?.path ?? message.attachments?.find((attachment) => attachment.kind === "image")?.path;
  const src = picture && previewImage(picture)?.src;
  if (src) return <img src={src} alt="" className={cn("shrink-0 rounded-sm object-cover", small ? "size-4" : "-my-0.5 size-5")} />;
  const Icon = sent.files.length || message.attachments?.some((attachment) => attachment.kind !== "image") ? FileIcon
    : /^https?:\/\/\S+$/.test(message.text?.trim() ?? "") ? Link : null;
  return Icon && <Icon size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />;
}

function QuotedCard({ message, name }: { message: Message; name: string }) {
  return (
    <div className="w-62 max-w-[calc(100vw-1rem)] rounded-xl bg-composer p-3 text-base text-ink shadow-base ring-1 ring-hairline/40">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 truncate font-medium">{name}</span>
        <span className="shrink-0 text-sm tabular-nums text-ink-tertiary">{formatTime(message.at)}</span>
      </div>
      <p dir="auto" className="mt-0.5 line-clamp-2 break-words text-ink-secondary">{excerptOf(message)}</p>
    </div>
  );
}

/** The message this one answers, as an outlined pill over its bubble that leads back to it. */
export function ReplyQuote({ message, fallbackName, gap, onJump }: {
  message: Message;
  fallbackName?: string;
  gap?: RowGap;
  onJump: () => void;
}) {
  const name = replyAuthor(message, fallbackName);
  return (
    <HoverCard card={<QuotedCard message={message} name={name} />}>
      {(anchor) => (
        <button
          {...anchor}
          type="button"
          data-reply-quote=""
          onClick={(event) => { anchor.onClick(event); if (!event.defaultPrevented) onJump(); }}
          aria-label={`${t("chat.reply.replyingTo", { name })}: ${excerptOf(message)}`}
          className={cn("mb-1 flex max-w-63 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-start text-ink-secondary ring-1 ring-inset ring-line transition-colors duration-fast hover:bg-fill hover:text-ink focus-visible:outline-2 focus-visible:outline-focus",
            gap ? cn("text-sm leading-4", QUOTE_MARGIN[gap]) : "mt-3 text-base leading-5")}
        >
          <QuotedMedia message={message} small={gap !== undefined} />
          <span dir="auto" className="min-w-0 truncate">{excerptOf(message)}</span>
        </button>
      )}
    </HoverCard>
  );
}

export function ComposerReplyStrip({
  message,
  fallbackName,
  onOpen,
  onClear,
}: {
  message: Message;
  fallbackName?: string;
  onOpen: () => void;
  onClear?: () => void;
}) {
  const who = t("chat.reply.replyingTo", { name: replyAuthor(message, fallbackName) });
  const excerpt = excerptOf(message);
  return (
    <div
      role="group"
      aria-label={who}
      title={who}
      data-composer-reply=""
      className="relative mb-2 flex min-w-0 text-sm text-ink-secondary"
    >
      <button
        type="button"
        onClick={onOpen}
        title={t("chat.reply.jump")}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1.5 rounded-menu-row py-1.5 ps-2.5 text-start ring-1 ring-inset ring-line transition-colors duration-fast ease-out hover:bg-fill hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
          onClear ? "pe-8" : "pe-2.5",
        )}
      >
        <Reply size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0 rtl:-scale-x-100" />
        <span className="sr-only">{who}: </span>
        <span dir="auto" className="min-w-0 flex-1 truncate">{excerpt}</span>
      </button>
      {onClear && (
        <IconButton size="sm" onClick={onClear} label={t("chat.reply.cancel")} className="absolute end-0.5 top-1/2 -translate-y-1/2" icon={<X size={14} strokeWidth={1.5} aria-hidden="true" />} />
      )}
    </div>
  );
}
