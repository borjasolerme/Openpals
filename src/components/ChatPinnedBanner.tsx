import { Pin, X } from "lucide-react";
import type { Bot, Message } from "@/state/store-types";
import { t } from "@/lib/i18n";
import { peerLine } from "@/lib/peer-message";
import { citationPreviewText } from "@/lib/citations";
import { IconButton } from "./ui/IconButton";

/** The chat's pinned message above the transcript: who said it, a one-line preview that jumps to it, and Unpin. */
export function PinnedBanner({
  bot,
  pinnedId,
  messages,
  onJump,
  onUnpin,
}: {
  bot: Bot;
  pinnedId?: string;
  messages: Message[];
  onJump: (messageId: string) => void;
  onUnpin?: () => void;
}) {
  const pinned = messages.find((m) => m.id === pinnedId);
  if (!pinned || pinned.kind !== "text") return null;
  const pinnedPeer = peerLine(pinned);
  const sender =
    pinned.role === "user" ? (pinnedPeer?.name ?? t("chat.you")) : (pinned.from?.name ?? bot.name);
  const text = citationPreviewText(pinnedPeer?.body ?? pinned.text ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return (
    <div className="w-full px-5">
      <div className="mb-2 flex items-center gap-2 rounded-lg border border-accent/25 bg-accent/7 px-3 py-1.5">
        <Pin size={12} className="shrink-0 text-accent" />
        <button
          onClick={() => onJump(pinned.id)}
          className="flex min-w-0 flex-1 items-baseline gap-2 text-left"
          title={t("chat.pinnedJump")}
        >
          <span className="shrink-0 text-sm font-medium text-accent">{sender}</span>
          <span dir="auto" className="truncate text-base text-ink-secondary">{text}</span>
        </button>
        {onUnpin && <IconButton
          size="sm"
          onClick={onUnpin}
          label={t("chat.unpinMessage")}
          title={t("chat.unpin")}
          icon={<X size={13} />}
          className="-my-1 -me-1.5 shrink-0"
        />}
      </div>
    </div>
  );
}
