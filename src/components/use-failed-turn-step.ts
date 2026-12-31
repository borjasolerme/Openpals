import { useState } from "react";
import { t } from "@/lib/i18n";
import { useCompact } from "@/lib/use-compact";
import { useStoreDispatch } from "@/state/store-select";
import type { Message } from "@/state/store-types";

export interface FailedTurnStep {
  label: string;
  title?: string;
  onClick: () => void;
}

/** What has to happen before sending a failed message again can help; undefined when Retry can. Once the person has
 * gone to do it, Retry is offered again. */
export function useFailedTurnStep(tool: NonNullable<Message["tool"]>, botId: string | undefined, threadId: string | undefined): FailedTurnStep | undefined {
  const dispatch = useStoreDispatch();
  const { compact } = useCompact();
  const [taken, setTaken] = useState(false);
  if (tool.retryable !== false || taken) return undefined;
  const step = (label: string, take: () => void, title?: string): FailedTurnStep => ({ label, title, onClick: () => { take(); setTaken(true); } });
  switch (tool.kind) {
    case "sign_in":
      return step(t("accounts.signInAgain"), () => dispatch({ type: "toggleAppSettings", open: true, section: "engines" }), t("chat.notice.signInHint"));
    case "usage_limit":
      return tool.limitResetsAt && tool.limitResetsAt <= Date.now() ? undefined
        : step(t("limits.seeUsage"), () => dispatch({ type: "toggleAppSettings", open: true, section: "usage" }));
    case "context_full":
      return botId && threadId ? step(t("contextWarning.compactNow"), () => compact(`/api/bots/${botId}/compact`, { threadId })) : undefined;
    default:
      return undefined;
  }
}
