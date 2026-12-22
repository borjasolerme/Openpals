import { useEffect, useState } from "react";
import { CheckCheck, Pin } from "lucide-react";
import type { InboxItem } from "../../shared/inbox";
import { api, useStore } from "@/state/store";
import type { Action } from "@/state/store-types";
import { openMessage } from "@/lib/open-message";
import { t } from "@/lib/i18n";
import { doneInInbox, refreshInbox, useInbox } from "@/lib/inbox";
import { setNotificationTrayPinned } from "@/lib/notification-preferences";
import { InboxList, InboxSection } from "./InboxList";
import type { NotificationLogEntry } from "../../shared/notification";
import { RoundButton } from "./ui/RoundButton";
import { SidePanel, SidePanelHeader } from "./side-panel/SidePanel";

const EARLIER_LIMIT = 50;

interface RoomThreads { threadId: string; name: string; tasks?: ReadonlyArray<{ threadId: string }> }

/** What the person already read, as inbox rows: the latest of each conversation that is not in the inbox now. */
export function earlierItems(entries: readonly NotificationLogEntry[], current: readonly InboxItem[], rooms: readonly RoomThreads[]): InboxItem[] {
  const shown = new Set(current.map((item) => item.threadId));
  const rows: InboxItem[] = [];
  for (const entry of entries) {
    if (rows.length >= EARLIER_LIMIT) break;
    if (!entry.read || !entry.threadId || shown.has(entry.threadId)) continue;
    shown.add(entry.threadId);
    const room = rooms.find((candidate) => candidate.threadId === entry.threadId || candidate.tasks?.some((task) => task.threadId === entry.threadId));
    rows.push({
      id: entry.id, at: entry.at, reason: "message", needsYou: false, botId: entry.botId, botName: entry.botName, threadId: entry.threadId,
      text: entry.body || entry.title, ...(entry.messageId ? { messageId: entry.messageId } : {}), ...(room ? { roomName: room.name } : {}),
    });
  }
  return rows;
}

/** Marks entries read on the server; if that fails, reloads the feed so the UI shows what the server has. */
export async function postNotificationRead(path: string, dispatch: (action: Action) => void): Promise<void> {
  try {
    await api(path, { method: "POST" });
    return;
  } catch {
    // The resync below shows what the server kept.
  }
  try {
    const { notifications } = await api<{ notifications?: unknown }>("/api/notifications");
    if (Array.isArray(notifications)) dispatch({ type: "notificationsHydrated", notifications });
  } catch {
    // Offline: the next hydration corrects the badge.
  }
}

/** The inbox beside the chat: what rests on the person, what is new, and the notifications already read. */
export function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { items, error } = useInbox(state.notifications);
  const [now, setNow] = useState(() => Date.now());
  const earlier = earlierItems(state.notifications, items ?? [], state.groups);
  const anyUnread = state.notifications.some((entry) => !entry.read);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const leave = () => { if (!state.notificationsPinned) onClose(); };
  const openItem = (item: InboxItem) => {
    void openMessage(item, state, dispatch);
    leave();
  };
  const togglePinned = () => {
    const pinned = !state.notificationsPinned;
    dispatch({ type: "toggleNotificationsPinned", pinned });
    setNotificationTrayPinned(pinned);
  };
  const markAllRead = () => {
    dispatch({ type: "notificationsMarkAllRead" });
    void postNotificationRead("/api/notifications/read-all", dispatch).then(refreshInbox);
  };

  return (
    <SidePanel aria-label={t("inbox.title")}>
      <SidePanelHeader closeLabel={t("inbox.close")} onClose={onClose} title={t("inbox.title")}
        actions={<>
          {anyUnread && <RoundButton label={t("notifications.markAllRead")} icon={<CheckCheck size={16} />} onClick={markAllRead} />}
          <RoundButton label={state.notificationsPinned ? t("notifications.unpin") : t("notifications.pin")} aria-pressed={state.notificationsPinned}
            icon={<Pin size={16} fill={state.notificationsPinned ? "currentColor" : "none"} />} onClick={togglePinned} />
        </>} />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pb-3">
        {!items?.length && <p className="px-2.5 py-2 text-base text-ink-secondary">{error ? t("inbox.error") : items ? t("inbox.empty") : t("inbox.loading")}</p>}
        {items && <InboxList items={items} bots={state.bots} now={now} onOpen={openItem} onDone={(item) => void doneInInbox(item)} />}
        {earlier.length > 0 && <InboxSection title={t("inbox.earlier")} items={earlier} bots={state.bots} now={now} onOpen={openItem} />}
      </div>
    </SidePanel>
  );
}
