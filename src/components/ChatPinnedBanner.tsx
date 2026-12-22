import { Pin, X } from "lucide-react";
import type { Message } from "@/state/store-types";
import { t } from "@/lib/i18n";
import { peerLine } from "@/lib/peer-message";
import { citationPreviewText } from "@/lib/citations";
import { IconButton } from "./ui/IconButton";

/** The chat's pinned message above the transcript: who said it, a one-line preview that jumps to it, and Unpin. */
export function PinnedBanner({
  fallbackName,
  pinnedId,
  messages,
  onJump,
  onUnpin,
}: {
  /** Names a bot's message that does not say who sent it. */
  fallbackName: string;
  pinnedId?: string;
  messages: Message[];
  onJump: (messageId: string) => void;
  onUnpin?: () => void;
}) {
  const pinned = messages.find((m) => m.id === pinnedId);
  if (!pinned || pinned.kind !== "text") return null;
  const pinnedPeer = peerLine(pinned);
  const sender =
    pinned.role === "user" ? (pinnedPeer?.name ?? t("chat.you")) : (pinned.from?.name ?? fallbackName);
  const text = citationPreviewText(pinnedPeer?.body ?? pinned.text ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return (
    <div className="chat-gutter w-full">
      <div className="mb-2 flex items-center gap-2 rounded-xl bg-composer py-2 ps-3 pe-2 shadow-(--shadow-float) ring-[0.5px] ring-line">
        <Pin size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
        <button
          onClick={() => onJump(pinned.id)}
          className="flex min-w-0 flex-1 items-baseline gap-2 text-start"
          title={t("chat.pinnedJump")}
        >
          <span className="shrink-0 text-base font-medium text-ink">{sender}</span>
          <span dir="auto" className="truncate text-base text-ink-secondary">{text}</span>
        </button>
        {onUnpin && <IconButton
          size="sm"
          onClick={onUnpin}
          label={t("chat.unpinMessage")}
          title={t("chat.unpin")}
          icon={<X size={12} />}
          className="-my-1 shrink-0 text-ink-tertiary"
        />}
      </div>
    </div>
  );
}
