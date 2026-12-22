import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, Clock, X } from "lucide-react";
import type { AutomationIdea, AutomationIdeaDecision } from "../../shared/automation-ideas";
import { useAutomationIdeas } from "@/lib/automation-ideas";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import { BotAvatar, type BotAvatarProps } from "./Avatar";
import { Dialog } from "./ui/Dialog";

const THROW_PX = 110;
const LEAVE_MS = 220;
const CARD_RADIUS = 28;
const KIND_LABEL = { new: "ideas.kind.new", better: "ideas.kind.better", check: "ideas.kind.check" } as const;

function IdeaCard({ idea, bot, depth, dx, dragging, onPointerDown }: {
  idea: AutomationIdea;
  bot: BotAvatarProps["bot"] & { name: string };
  depth: number;
  dx: number;
  dragging: boolean;
  onPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const top = depth === 0;
  const yes = top ? Math.max(0, Math.min(1, dx / THROW_PX)) : 0;
  const no = top ? Math.max(0, Math.min(1, -dx / THROW_PX)) : 0;
  return (
    <div
      data-idea={idea.id}
      aria-hidden={top ? undefined : true}
      onPointerDown={onPointerDown}
      className={cn("ui-modal absolute inset-0 flex select-none flex-col p-6", top ? "cursor-grab touch-none active:cursor-grabbing" : "pointer-events-none")}
      style={{
        borderRadius: CARD_RADIUS,
        transform: top ? `translateX(${dx}px) rotate(${dx / 18}deg)` : `translateY(${depth * 30}px) scale(${1 - depth * 0.06})`,
        transition: dragging ? "none" : `transform ${LEAVE_MS + 40}ms cubic-bezier(.2,.8,.2,1)`,
        zIndex: 10 - depth,
      }}
    >
      <span aria-hidden="true" className="pointer-events-none absolute left-6 top-6 -rotate-12 rounded-lg border-2 border-success px-2.5 py-0.5 text-3xl font-semibold tracking-wide text-success" style={{ opacity: yes }}>{t("ideas.stampYes")}</span>
      <span aria-hidden="true" className="pointer-events-none absolute right-6 top-6 rotate-12 rounded-lg border-2 border-danger px-2.5 py-0.5 text-3xl font-semibold tracking-wide text-danger" style={{ opacity: no }}>{t("ideas.stampNo")}</span>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <BotAvatar bot={bot} size={112} state="idle" label="" animated={top} />
      </div>
      <p className="text-sm font-medium text-ink-tertiary">{bot.name} · {t(KIND_LABEL[idea.kind])}</p>
      <h2 dir="auto" className="mt-1.5 text-3xl font-semibold text-ink [text-wrap:balance]">{idea.title}</h2>
      <p dir="auto" className="mt-2.5 text-lg leading-relaxed text-ink-secondary [text-wrap:pretty]">{idea.why}</p>
      {idea.meta && (
        <p dir="auto" className="mt-5 flex items-center gap-1.5 text-base text-ink-tertiary">
          {idea.kind === "new" && <Clock aria-hidden="true" className="size-3.5 shrink-0" />}
          {idea.meta}
        </p>
      )}
    </div>
  );
}

function Deck({ ideas, onDecide, onClose, panel }: {
  ideas: AutomationIdea[];
  onDecide: (id: string, decision: AutomationIdeaDecision) => Promise<void>;
  onClose: () => void;
  panel: React.RefObject<HTMLDivElement | null>;
}) {
  const { state } = useStore();
  const [flying, setFlying] = useState<{ id: string; dx: number } | null>(null);
  const [gone, setGone] = useState<readonly string[]>([]);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [total] = useState(ideas.length);
  const startX = useRef<number | null>(null);

  const shown = ideas.filter((idea) => !gone.includes(idea.id));
  const top = shown[0];
  const answered = Math.max(0, total - shown.length);

  const decide = (decision: AutomationIdeaDecision) => {
    if (!top || flying) return;
    setError("");
    const id = top.id;
    setFlying({ id, dx: decision === "yes" ? 640 : -640 });
    const landed = window.setTimeout(() => {
      setGone((list) => [...list, id]);
      setFlying(null);
      setDx(0);
    }, LEAVE_MS);
    onDecide(id, decision).catch((cause: unknown) => {
      window.clearTimeout(landed);
      setGone((list) => list.filter((entry) => entry !== id));
      setFlying(null);
      setDx(0);
      setError(cause instanceof Error && cause.message ? cause.message : t("ideas.error"));
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") { event.preventDefault(); decide("yes"); }
      if (event.key === "ArrowLeft") { event.preventDefault(); decide("no"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (flying) return;
    startX.current = event.clientX;
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const move = (next: PointerEvent) => { if (startX.current !== null) setDx(next.clientX - startX.current); };
    const up = (next: PointerEvent) => {
      const moved = startX.current === null ? 0 : next.clientX - startX.current;
      startX.current = null;
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (Math.abs(moved) > THROW_PX) decide(moved > 0 ? "yes" : "no");
      else setDx(0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const botFor = (idea: AutomationIdea) => {
    const bot = state.bots.find((candidate) => candidate.id === idea.botId);
    return bot ?? { name: "", color: "silver" as const };
  };

  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t("ideas.title")}
      className="relative flex max-h-full w-full max-w-90 flex-col items-center" style={{ outline: "none" }}>
      <div className="mb-4 flex w-full items-center justify-between px-1 text-white/85">
        <span className="text-base font-medium">{t("ideas.title")}</span>
        <span className="flex items-center gap-3 text-base tabular-nums">
          {top && t("ideas.counter", { index: answered + 1, total })}
          <button type="button" aria-label={t("ideas.close")} onClick={onClose} className="rounded-full p-1 hover:bg-white/10">
            <X aria-hidden="true" className="size-4" />
          </button>
        </span>
      </div>
      <div className="relative mb-10 h-[min(28.75rem,calc(100dvh-13rem))] min-h-80 w-full">
        {top ? shown.slice(0, 3).map((idea, depth) => (
          <IdeaCard key={idea.id} idea={idea} bot={botFor(idea)} depth={depth} dx={depth === 0 ? (flying?.id === idea.id ? flying.dx : dx) : 0} dragging={dragging}
            onPointerDown={depth === 0 ? onPointerDown : undefined} />
        )).reverse() : (
          <div className="ui-modal absolute inset-0 flex flex-col items-center justify-center p-8 text-center" style={{ borderRadius: CARD_RADIUS }}>
            <h2 className="text-2xl font-semibold text-ink [text-wrap:balance]">{t("ideas.doneTitle")}</h2>
            <p className="mt-2 text-lg text-ink-secondary [text-wrap:pretty]">{t("ideas.doneBody")}</p>
          </div>
        )}
      </div>
      {error && <p role="alert" className="-mt-6 mb-3 max-w-full text-center text-base text-white">{error}</p>}
      <div className={cn("flex items-center gap-6", !top && "invisible")}>
        <button type="button" aria-label={t("ideas.no")} onClick={() => decide("no")}
          className="flex size-15 items-center justify-center rounded-full bg-composer text-ink shadow-lg ring-[0.5px] ring-line transition hover:scale-105 active:scale-95">
          <X aria-hidden="true" className="size-6" strokeWidth={2.25} />
        </button>
        <button type="button" aria-label={t("ideas.yes")} onClick={() => decide("yes")}
          className="flex size-15 items-center justify-center rounded-full bg-accent text-white shadow-lg transition hover:scale-105 active:scale-95">
          <Check aria-hidden="true" className="size-6" strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}

export function AutomationIdeasDeck() {
  const { state, open, close, decide } = useAutomationIdeas();
  if (!open || !state) return null;
  return (
    <Dialog open onClose={close}>
      {(panel, closeSheet) => <Deck ideas={state.ideas} onDecide={decide} onClose={closeSheet} panel={panel} />}
    </Dialog>
  );
}
