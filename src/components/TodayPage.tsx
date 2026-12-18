import { useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import type { Nudge } from "../../shared/nudges";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { todayBridge, useNudges, type NudgeBotLook, type WaitingRow } from "@/lib/nudges";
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
          <Button size="sm" disabled={busy} onClick={run(onAct)}>{nudge.action ?? t("today.open")}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={run(onDone)}>{t("today.done")}</Button>
        </div>
      </div>
    </div>
  );
}

const WAITING_TEXT = { reply: "today.waitingReply", "signed-out": "today.waitingSignedOut", place: "today.waitingPlace" } as const;
const ROW_FOCUS = "outline-none focus-visible:bg-menu-hover";

function WaitingLine({ row, bot, onOpen }: { row: WaitingRow; bot: NudgeBotLook | undefined; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-menu-hover", ROW_FOCUS)}>
      <BotAvatar bot={bot ?? { name: "", color: "silver" }} size={28} state="happy" animated={false} label="" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-ink-tertiary">{bot?.name ?? ""}</span>
        <span dir="auto" className="line-clamp-2 text-base leading-snug text-ink">{row.text ?? t(WAITING_TEXT[row.kind])}</span>
      </span>
      <ChevronRight aria-hidden="true" size={15} className="shrink-0 text-ink-tertiary" />
    </button>
  );
}

export function TodayPage() {
  const { state, bots, waiting, ideas, error, act, done, mute, askNow } = useNudges();
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const bridge = todayBridge();

  useLayoutEffect(() => {
    if (!bridge) return;
    for (const element of [document.documentElement, document.body]) {
      element.style.background = "var(--color-menu)";
      element.style.overflow = "hidden";
    }
  }, [bridge]);

  useLayoutEffect(() => {
    if (!card.current || !bridge) return;
    const observer = new ResizeObserver(() => bridge.resize(Math.ceil(card.current!.getBoundingClientRect().height)));
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [bridge]);

  const botFor = (botId: string) => bots.find((bot) => bot.id === botId);
  const openApp = () => (bridge ? bridge.openApp() : location.assign("/"));
  const openIdeas = () => (bridge ? bridge.openIdeas() : location.assign("/"));
  const openThread = (row: WaitingRow) => (bridge ? bridge.openThread(row.botId, row.threadId) : location.assign("/"));
  const nudges = state?.enabled ? state.nudges : [];
  const muted = Boolean(state?.mutedUntil);
  const ask = async () => {
    setAsking(true);
    try {
      await askNow();
      setAsked(true);
    } finally {
      setAsking(false);
    }
  };
  const emptyText = error ? t("today.error")
    : state && !state.enabled ? t("today.off")
    : asking ? t("today.asking")
    : asked ? t("today.nothingFound")
    : t("today.empty");

  return (
    <div className={cn(!bridge && "p-2")}>
      <div className={cn("w-full", bridge ? "max-h-dvh overflow-y-auto bg-menu" : "ui-modal max-w-90 overflow-hidden shadow-lg")}>
        <div ref={card}>
          {waiting.length > 0 && (
            <>
              <div className="px-4 pb-1 pt-3 text-base font-semibold text-ink">{t("today.waiting")}</div>
              {waiting.map((row) => <WaitingLine key={row.threadId} row={row} bot={botFor(row.botId)} onOpen={() => openThread(row)} />)}
              <div className="ui-modal-divider" />
            </>
          )}
          <div className="flex items-baseline justify-between gap-3 px-4 pb-1.5 pt-3">
            <span className="text-base font-semibold text-ink">{t("today.title")}</span>
            {muted
              ? <span className="text-sm text-ink-tertiary">{t("today.mutedUntilTomorrow")}</span>
              : nudges.length > 0 && <button type="button" onClick={() => void mute()} className="text-sm text-ink-tertiary hover:text-ink-secondary">{t("today.mute")}</button>}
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
            <div className="flex items-center justify-between gap-3 px-4 pb-3">
              <p className="text-base text-ink-secondary">{emptyText}</p>
              {state?.enabled && !error && !asked && (
                <Button size="sm" variant="ghost" disabled={asking} onClick={() => void ask()} className="shrink-0">{t("today.askNow")}</Button>
              )}
            </div>
          )}
          {ideas > 0 && (
            <button type="button" onClick={openIdeas} className={cn("flex w-full items-center gap-2.5 px-4 py-2.5 text-start text-base text-ink hover:bg-menu-hover", ROW_FOCUS)}>
              <Sparkles aria-hidden="true" size={15} className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate">{ideas === 1 ? t("today.ideasOne") : t("today.ideasMany", { count: ideas })}</span>
              <ChevronRight aria-hidden="true" size={15} className="shrink-0 text-ink-tertiary" />
            </button>
          )}
          <div className="ui-modal-divider" />
          <button type="button" onClick={openApp} className={cn("w-full px-4 py-2.5 text-start text-base text-ink-secondary hover:bg-menu-hover", ROW_FOCUS)}>
            {t("today.openApp")}
          </button>
        </div>
      </div>
    </div>
  );
}
