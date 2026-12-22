import { Inbox } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { needsYouCount, useInbox } from "@/lib/inbox";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";

/** Opens the inbox beside the chat; its badge counts what rests on the person. */
export function SidebarInboxButton({ className, size = 18 }: { className: string; size?: number }) {
  const dispatch = useStoreDispatch();
  const open = useStoreSelector((state) => state.sidePanel === "notifications");
  const { items } = useInbox(useStoreSelector((state) => state.notifications));
  const count = needsYouCount(items);
  const label = count > 0 ? t("inbox.titleCount", { count }) : t("inbox.title");
  return (
    <button type="button" data-sidebar-inbox="" aria-label={label} title={label} aria-pressed={open}
      onClick={() => dispatch({ type: "toggleNotifications" })} className={cn(className, "relative")}>
      <Inbox size={size} strokeWidth={1.5} aria-hidden="true" />
      {count > 0 && <span aria-hidden="true" className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-xs font-medium leading-none text-accent-ink tabular-nums">{count > 99 ? "99+" : count}</span>}
    </button>
  );
}
