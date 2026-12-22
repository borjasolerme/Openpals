import { ArrowDown, ArrowUp, X } from "lucide-react";
import { t } from "@/lib/i18n";

/** "3 new", leading up to the first unread message or down to the ones that just arrived. */
export function NewMessagesPill({ count, direction, leaving = false, onGo, onDismiss }: {
  count: number;
  direction: "up" | "down";
  leaving?: boolean;
  onGo: () => void;
  onDismiss: () => void;
}) {
  if (leaving) return null;
  const Arrow = direction === "up" ? ArrowUp : ArrowDown;
  return (
    <div data-new-messages={direction} className="pointer-events-auto relative rounded-full bg-accent text-base text-white shadow-knob">
      <button type="button" onClick={onGo} title={t(direction === "up" ? "chat.newMessages.up" : "chat.jumpToLatest")} className="flex items-center gap-0.5 rounded-full py-1 pe-6.5 ps-1 leading-5">
        <span className="flex size-5 items-center justify-center"><Arrow size={14} aria-hidden="true" /></span>
        <span className="tabular-nums">{t("chat.newMessages.count", { count })}</span>
      </button>
      <button type="button" onClick={onDismiss} aria-label={t("chat.newMessages.dismiss")} title={t("chat.newMessages.dismiss")}
        className="absolute end-1 top-1 flex size-5 items-center justify-center rounded-full opacity-80 hover:opacity-100">
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}
