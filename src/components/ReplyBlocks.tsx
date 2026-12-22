import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import type { ReplyBlock } from "@/lib/formatted-reply";
import { t } from "@/lib/i18n";
import { joinedCorners, MESSAGE_LINE, SIMPLE_BOT_BUBBLE, SIMPLE_BOT_BUBBLE_MAX, type BubbleJoin } from "./chat-bubble";
import { MessageBoundary } from "./MessageBoundary";

/** Simple mode: what came with a reply, on its own under the reply's bubble. */
export function UnderBubble({ children }: { children: ReactNode }) {
  return (
    <div data-under-bubble className={cn("mt-1 flex w-full flex-col items-start empty:hidden", SIMPLE_BOT_BUBBLE_MAX)}>
      <MessageBoundary fallbackText={t("attach.unavailable")}>{children}</MessageBoundary>
    </div>
  );
}

/** Simple mode's reply with tables: the prose in bubbles and each table in its own card at the message's full width, so
 * every column shows. The first and last prose bubbles take the row's join corners; a table breaks the join. The first
 * block carries the reactions, and the hover tray sits beside it. */
export function ReplyBlocks({ blocks, join, citation, tray, reactions, render }: {
  blocks: readonly ReplyBlock[];
  join?: BubbleJoin;
  citation: { messageId: string; ownerType: "bot" | "group"; ownerId: string; threadId: string };
  tray?: ReactNode;
  reactions?: ReactNode;
  render: (text: string) => ReactNode;
}) {
  const last = blocks.length - 1;
  return (
    <div
      data-reply-blocks
      className="flex w-full flex-col items-start gap-1"
      data-citation-source={citation.messageId}
      data-citation-owner-type={citation.ownerType}
      data-citation-owner={citation.ownerId}
      data-citation-thread={citation.threadId}
    >
      {blocks.map((block, index) => {
        const pills = index === 0 && reactions;
        const body = block.kind === "table"
          ? <div key={index} data-reply-table className="relative my-2 w-full text-lg max-w-[var(--chat-card-pct)] first:mt-0 last:mb-0">{render(block.text)}{pills}</div>
          : (
            <div key={index} data-chat-bubble="simple" className={cn("relative w-fit", SIMPLE_BOT_BUBBLE_MAX, SIMPLE_BOT_BUBBLE,
              joinedCorners("start", { above: index === 0 && Boolean(join?.above), below: index === last && Boolean(join?.below) }))}>
              {render(block.text)}
              {pills}
            </div>
          );
        return index === 0 && tray ? <div key={index} className={cn(MESSAGE_LINE, "items-center", block.kind === "table" && "[&>.message-tray]:self-start")}>{body}{tray}</div> : body;
      })}
    </div>
  );
}
