import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { t } from "@/lib/i18n";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** The Live call a bot is on, and how long it has lasted once that is known. */
export function SidebarCallTime({ startedAt }: { startedAt: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  return (
    <span role="img" aria-label={t("call.live.badge")} title={t("call.live.badge")} data-testid="live-call-badge"
      className="flex h-5.5 shrink-0 items-center gap-1 self-center rounded-full bg-success px-2 text-xs font-medium tabular-nums text-white">
      <Phone className="size-3 shrink-0" />
      {startedAt !== null && clock(Math.max(0, Math.floor((now - startedAt) / 1000)))}
    </span>
  );
}

export function RailCallBadge() {
  return (
    <span className="absolute -right-1 -top-1 flex rounded-full bg-panel p-0.5">
      <Phone className="size-3 shrink-0 text-success" role="img" aria-label={t("call.live.badge")} data-testid="live-call-badge">
        <title>{t("call.live.badge")}</title>
      </Phone>
    </span>
  );
}
