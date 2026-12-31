import { useEffect, useMemo, useState } from "react";
import type { Message } from "@/state/store-types";
import { DEFAULT_FIRST_REPLY_NOTICE_MS } from "../../shared/first-reply-rescue";
import { t } from "./i18n";
import type { LiveActivityPhrases } from "./live-activity";

const LATE_AFTER_MS = 90_000;

/** What the working line says once the AI has sent nothing for about 90 seconds since its turn started; null before
 * that, and from its first output on. The server's notice says when the silence began and ended: it leaves out time
 * spent waiting for a person, a queue or a computer. */
export function useLateAnswerPhrases(messages: readonly Message[]): LiveActivityPhrases | null {
  const notice = useMemo(() => messages.findLast((message) => message.tool?.rescue), [messages]);
  const rescue = notice?.tool?.rescue;
  const lateAt = notice && !rescue?.settled && !rescue?.over ? notice.at + LATE_AFTER_MS - DEFAULT_FIRST_REPLY_NOTICE_MS : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (lateAt === null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, lateAt - Date.now()));
    return () => clearTimeout(timer);
  }, [lateAt]);
  return lateAt !== null && now >= lateAt ? { phase: "late-answer", phrases: [t("chat.activity.notAnswering")] } : null;
}
