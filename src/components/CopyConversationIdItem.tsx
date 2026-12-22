import { Check, ClipboardCopy } from "lucide-react";
import { useCopyFeedback } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import { MenuItem } from "./ui/MenuItem";

/** Copies the conversation's ID and says so with a check, leaving the menu open. */
export function CopyConversationIdItem({ threadId }: { threadId: string }) {
  const { state, copy } = useCopyFeedback(threadId);
  return (
    <MenuItem
      onClick={copy}
      icon={state === "copied" ? <Check size={16} /> : <ClipboardCopy size={16} />}
      label={t("sidebar.copyConversationId")}
    />
  );
}
