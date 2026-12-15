import { useLayoutEffect, useRef, useState } from "react";
import type { Nudge } from "../../shared/nudges";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { todayBridge, useNudges, type NudgeBotLook } from "@/lib/nudges";
import { BotAvatar } from "./Avatar";
import { Button } from "./ui/Button";

const JUST_NOW_MS = 2 * 60_000;

function deliveredLabel(at: number, now: number): string {
  if (now - at < JUST_NOW_MS) return t("today.now");
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(at);
}

function NudgeRow({ nudge, bot, onAct, onDone }: { nudge: Nudge; bot: NudgeBotLook | undefined; onAct: () => Promise<void>; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const run = (task: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex gap-3 px-4 py-3 hover:bg-menu-hover">
      <BotAvatar bot={bot ?? { name: "", color: "silver" }} size={28} state="happy" animated={false} label="" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm text-ink-tertiary">{bot?.name ?? ""}</span>
          <span className="shrink-0 text-sm text-ink-tertiary tabular-nums">{deliveredLabel(nudge.deliveredAt, Date.now())}</span>
        </div>
        <p dir="auto" className="mt-0.5 text-base leading-snug text-ink">{nudge.text}</p>
        <div className="mt-2 flex gap-1.5">
          <Button size="sm" disabled={busy} onClick={run(onAct)}>{nudge.action}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={run(onDone)}>{t("today.done")}</Button>
        </div>
      </div>
    </div>
  );
}

export function TodayPage() {
  const { state, bots, error, act, done, mute } = useNudges();
  const card = useRef<HTMLDivElement>(null);
  const bridge = todayBridge();

  useLayoutEffect(() => {
    if (!bridge) return;
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
  }, [bridge]);

  useLayoutEffect(() => {
    if (!card.current || !bridge) return;
    const observer = new ResizeObserver(() => bridge.resize(Math.ceil(card.current!.getBoundingClientRect().height)));
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [bridge]);

  const botFor = (botId: string) => bots.find((bot) => bot.id === botId);
  const openApp = () => (bridge ? bridge.openApp() : location.assign("/"));
  const nudges = state?.enabled ? state.nudges : [];
  const muted = Boolean(state?.mutedUntil);

  return (
    <div className={cn("p-2", bridge && "min-h-dvh bg-transparent")}>
      <div ref={card} className="ui-modal w-full max-w-90 overflow-hidden shadow-lg">
        <div className="flex items-baseline justify-between gap-3 px-4 pb-2 pt-3.5">
          <span className="text-base font-semibold text-ink">{t("today.title")}</span>
          {state?.enabled && (muted
            ? <span className="text-sm text-ink-tertiary">{t("today.mutedUntilTomorrow")}</span>
            : <button type="button" onClick={() => void mute()} className="text-sm text-ink-tertiary hover:text-ink-secondary">{t("today.mute")}</button>)}
        </div>
        {nudges.map((nudge) => (
          <NudgeRow
            key={nudge.id}
            nudge={nudge}
            bot={botFor(nudge.botId)}
            onAct={async () => {
              await act(nudge);
              bridge?.openThread(nudge.botId, nudge.threadId);
            }}
            onDone={() => done(nudge)}
          />
        ))}
        {!nudges.length && (
          <p className="px-4 pb-3 text-base text-ink-secondary">
            {error ? t("today.error") : state && !state.enabled ? t("today.off") : t("today.empty")}
          </p>
        )}
        <div className="ui-modal-divider" />
        <button type="button" onClick={openApp} className="w-full px-4 py-2.5 text-start text-base text-ink-secondary hover:bg-menu-hover">
          {t("today.openApp")}
        </button>
      </div>
    </div>
  );
}
