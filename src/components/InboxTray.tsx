import { useEffect } from "react";
import type { InboxItem } from "../../shared/inbox";
import { t } from "@/lib/i18n";
import { needsYouCount, useInbox } from "@/lib/inbox";
import { useStoreSelector } from "@/state/store-select";
import { inboxLine } from "./InboxList";

const row = (item: InboxItem) => ({
  label: `${item.roomName ? `${item.botName} · ${item.roomName}` : item.botName}: ${inboxLine(item)}`,
  botId: item.botId, threadId: item.threadId, messageId: item.messageId,
});

/** Keeps the Linux tray icon's menu the same as the inbox. */
export function InboxTray({ show }: { show: NonNullable<NonNullable<Window["ogb"]>["inboxTray"]> }) {
  const { items } = useInbox(useStoreSelector((state) => state.notifications));
  useEffect(() => {
    if (!items) return;
    const count = needsYouCount(items);
    show({
      sections: [
        { title: t("inbox.needsYou"), rows: items.filter((item) => item.needsYou).map(row) },
        { title: t("inbox.new"), rows: items.filter((item) => !item.needsYou).map(row) },
      ],
      tooltip: `Openpals: ${count > 0 ? t("inbox.titleCount", { count }) : t("inbox.title")}`,
      empty: t("inbox.empty"),
      open: t("inbox.openApp"),
    });
  }, [items, show]);
  return null;
}
