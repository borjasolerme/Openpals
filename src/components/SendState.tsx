import { useEffect, useMemo, useState } from "react";
import { splitTranscriptCitations } from "@/lib/citations";
import { highlightCitationSource } from "@/lib/citations-dom";
import { cn } from "@/lib/cn";
import { splitTranscriptAttachments } from "@/lib/composer-attachments";
import { forgetFailedSend, sendOrKeep, useFailedSends, type ComposerSend } from "@/lib/failed-sends";
import { t } from "@/lib/i18n";
import type { userBubbleStyle } from "@/lib/user-bubble-tone";
import type { Message } from "@/state/store-types";
import { useStoreDispatch } from "@/state/store-select";
import { AttachmentGallery } from "./AttachmentGallery";
import { BUBBLE_MAX, messageGlyphs, rowGap, SIMPLE_BUBBLE_MAX, SIMPLE_USER_BUBBLE } from "./chat-bubble";
import { SentCitations } from "./CitationUI";
import { MessageFold } from "./MessageFold";
import { ReplyQuote } from "./ReplyQuote";

const SLOW_SEND_MS = 2000;

/** A small moving bar under a message that is taking a while to leave. */
export function SendingBar({ since }: { since: number }) {
  const [slow, setSlow] = useState(() => Date.now() - since >= SLOW_SEND_MS);
  useEffect(() => {
    if (slow) return;
    const timer = setTimeout(() => setSlow(true), since + SLOW_SEND_MS - Date.now());
    return () => clearTimeout(timer);
  }, [since, slow]);
  return slow && (
    <span role="progressbar" aria-label={t("chat.send.sending")} className="absolute -bottom-2 end-2 h-1 w-5 overflow-hidden rounded-full bg-fill-strong">
      <span className="block h-full w-1/2 animate-sending rounded-full bg-ink-secondary" />
    </span>
  );
}

function FailedMessage({ send, messages, fallbackName, simple, bubbleStyle, onResend, onDelete }: {
  send: ComposerSend;
  messages: readonly Message[];
  fallbackName: string;
  simple: boolean;
  bubbleStyle?: ReturnType<typeof userBubbleStyle>;
  onResend: () => void;
  onDelete: () => void;
}) {
  const dispatch = useStoreDispatch();
  const { citations, display, images, files } = useMemo(() => {
    const cited = splitTranscriptCitations(send.text);
    return { citations: cited.citations, ...splitTranscriptAttachments(cited.display) };
  }, [send.text]);
  const target = send.replyToId ? messages.find((message) => message.id === send.replyToId) : undefined;
  const jumpTo = (messageId: string) => dispatch({ type: "focusMessage", threadId: send.threadId, messageId });
  const glyphs = simple ? messageGlyphs(display) : undefined;
  const action = "rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-focus";
  return (
    <div data-failed-send={send.sendId} className="flex w-full flex-col items-end">
      {target && <ReplyQuote message={target} fallbackName={fallbackName} gap={rowGap({ simple, room: send.type === "sendGroup" })} onJump={() => jumpTo(target.id)} />}
      {(images.length > 0 || files.length > 0) && <AttachmentGallery images={images} files={files} align="end" />}
      {display && (
        <div
          data-chat-bubble={simple ? "simple" : ""}
          data-glyphs={glyphs}
          style={glyphs === "emoji" ? undefined : bubbleStyle}
          className={cn("chat-text w-fit whitespace-pre-wrap text-ink [overflow-wrap:anywhere]",
            simple ? cn(SIMPLE_BUBBLE_MAX, glyphs !== "emoji" && SIMPLE_USER_BUBBLE) : cn(BUBBLE_MAX, "rounded-2xl bg-bubble-user px-4 py-2.5 text-lg"),
            bubbleStyle && glyphs !== "emoji" && "user-bubble-colored")}
        >
          <MessageFold>{display}</MessageFold>
        </div>
      )}
      <SentCitations citations={citations} onNavigate={async (citation) => {
        if (!messages.some((message) => message.id === citation.source.messageId)) return false;
        jumpTo(citation.source.messageId);
        return highlightCitationSource(citation);
      }} />
      <div className="mt-1 flex items-center gap-3 text-xs leading-4">
        <span role="alert" className="font-medium text-danger">{t("chat.send.failed")}</span>
        <button type="button" onClick={onResend} className={cn(action, "font-medium text-ink")}>{t("chat.send.resend")}</button>
        <button type="button" onClick={onDelete} className={cn(action, "text-ink-secondary hover:text-ink")}>{t("common.delete")}</button>
      </div>
    </div>
  );
}

/** Messages that did not reach the server, at the end of the transcript until they are sent again or deleted. */
export function FailedSends({ draftId, messages, fallbackName, simple, bubbleStyle }: {
  draftId: string;
  messages: readonly Message[];
  /** Names a quoted bot's message that does not say who sent it. */
  fallbackName: string;
  simple: boolean;
  bubbleStyle?: ReturnType<typeof userBubbleStyle>;
}) {
  const dispatch = useStoreDispatch();
  const failed = useFailedSends(draftId);
  const delivered = useMemo(() => failed.filter((send) => messages.some((message) => message.sendId === send.sendId)), [failed, messages]);
  useEffect(() => {
    for (const send of delivered) forgetFailedSend(draftId, send.sendId);
  }, [delivered, draftId]);
  return failed.filter((send) => !delivered.includes(send)).map((send) => (
    <FailedMessage key={send.sendId} send={send} messages={messages} fallbackName={fallbackName} simple={simple} bubbleStyle={bubbleStyle}
      onResend={() => sendOrKeep(dispatch, draftId, send)}
      onDelete={() => forgetFailedSend(draftId, send.sendId)} />
  ));
}
