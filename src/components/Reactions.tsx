import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Plus, SmilePlus } from "lucide-react";
import { isSingleEmoji, REACTIONS, type Reaction } from "../../shared/reactions";
import { Floating } from "@/components/Floating";
import { ACTION_ICON, messageActionClass } from "@/components/message-action";
import { usePopoverDismiss } from "@/hooks/use-popover-dismiss";
import { quickReactions, rememberEmoji, useEmojiPreferences } from "@/lib/emoji-preferences";
import type { Box } from "@/lib/floating";
import { reducedMotion } from "@/lib/reduced-motion";
import { useReactor } from "@/lib/reactor";
import { cn } from "@/lib/cn";
import { REACTED_PADDING, type RowGap } from "@/components/chat-bubble";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { api } from "@/state/store";
import type { Bot, Message } from "@/state/store-types";
import { useStoreRef } from "@/state/store-ref";

const EmojiPicker = lazy(() => import("@/components/EmojiPicker"));

const LABEL: Record<(typeof REACTIONS)[number], LocaleKey> = {
  "👍": "chat.reaction.yes",
  "👎": "chat.reaction.no",
  "❤️": "chat.reaction.love",
  "😂": "chat.reaction.laugh",
  "🎉": "chat.reaction.celebrate",
  "👀": "chat.reaction.looking",
};

const labelOf = (emoji: string) => (Object.hasOwn(LABEL, emoji) ? t(LABEL[emoji as keyof typeof LABEL]) : emoji);

type Entry = NonNullable<Message["reactions"]>[number];
const sameEntry = (a: Entry | null | undefined, b: Entry | null | undefined) => a?.emoji === b?.emoji && a?.at === b?.at;

function withOwn(message: Message, by: string, entry: Entry | null | undefined): Message {
  const reactions = [...(message.reactions ?? []).filter((reaction) => reaction.by !== by), ...(entry ? [entry] : [])];
  return { ...message, reactions: reactions.length ? reactions : undefined };
}

/** The newest tap on each message, from any of its controls: the server's answer to an older tap is out of date. */
const newestTap = new Map<string, number>();
let taps = 0;

export function useReaction(threadId: string, message: Message) {
  const { dispatch } = useStoreRef();
  const me = useReactor();
  const latest = useRef(message);
  useLayoutEffect(() => { latest.current = message; });
  const own = message.reactions?.find((reaction) => reaction.by === me);
  const mine = own?.emoji ?? null;
  const react = (emoji: Reaction) => {
    const on = mine !== emoji;
    if (on) rememberEmoji(emoji);
    const shown = on ? { emoji, by: me, at: Date.now() } : null;
    const key = `${threadId}:${message.id}`;
    const tap = ++taps;
    newestTap.set(key, tap);
    const newest = () => newestTap.get(key) === tap;
    dispatch({ type: "messagePatched", threadId, message: withOwn(message, me, shown) });
    api<{ message?: Message }>(`/api/threads/${threadId}/messages/${message.id}/reactions`, {
      method: "POST",
      body: JSON.stringify({ emoji, on }),
    })
      .then((body) => { if (body.message && newest()) dispatch({ type: "messagePatched", threadId, message: body.message }); })
      .catch((error: unknown) => {
        const now = latest.current.reactions?.find((reaction) => reaction.by === me);
        if (newest() && (sameEntry(now, shown) || sameEntry(now, own))) dispatch({ type: "messagePatched", threadId, message: withOwn(latest.current, me, own) });
        dispatch({ type: "error", message: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => { if (newest()) newestTap.delete(key); });
  };
  return { me, mine, react };
}

/** The row of quick reactions, and a "+" that opens the whole picker. */
export function ReactionBar({ mine, onPick, onMore, id, className }: {
  mine: string | null;
  onPick: (emoji: string) => void;
  onMore: () => void;
  id?: string;
  className?: string;
}) {
  const quick = quickReactions(useEmojiPreferences());
  const shown = mine && !quick.includes(mine) ? [...quick, mine] : quick;
  const row = useRef<HTMLDivElement>(null);
  const choices = () => [...(row.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = choices();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    const next = event.key === forward ? index + 1 : event.key === back ? index - 1
      : event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : null;
    if (next === null || !buttons.length) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[(next + buttons.length) % buttons.length]?.focus();
  };
  const button = "flex size-8 shrink-0 items-center justify-center rounded-full transition-transform hover:bg-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none";
  return (
    <div ref={row} id={id} role="toolbar" aria-label={t("chat.reactions")} onKeyDown={onKey}
      className={cn("popover-surface flex max-w-[calc(100vw-1rem)] items-center gap-0.5 overflow-x-auto rounded-full border border-hairline/50 p-1.5 shadow-lg [scrollbar-width:none]", className)}>
      {shown.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-pressed={mine === emoji}
          aria-label={labelOf(emoji)}
          title={labelOf(emoji)}
          onClick={() => onPick(emoji)}
          className={cn(button, "text-2xl leading-none hover:scale-110 motion-reduce:hover:scale-100", mine === emoji && "bg-accent/15")}
        >
          <span aria-hidden="true">{emoji}</span>
        </button>
      ))}
      <button type="button" aria-label={t("chat.reaction.more")} title={t("chat.reaction.more")} onClick={onMore} className={cn(button, "text-ink-secondary hover:text-ink")}>
        <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

export function EmojiPopover({ anchor, onPick, onClose }: { anchor: Box; onPick: (emoji: string) => void; onClose: () => void }) {
  return (
    <Suspense fallback={null}>
      <Floating anchor={anchor} onClose={onClose}>
        <EmojiPicker onPick={(emoji) => { onPick(emoji); onClose(); }} />
      </Floating>
    </Suspense>
  );
}

export function ReactAction({ threadId, message }: { threadId: string; message: Message }) {
  const { mine, react } = useReaction(threadId, message);
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState<Box | null>(null);
  const [end, setEnd] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  usePopoverDismiss(open, rootRef, () => close(rootRef.current?.contains(document.activeElement) ?? false));

  useLayoutEffect(() => {
    if (!open) return;
    const bar = rootRef.current?.querySelector<HTMLElement>("[role=toolbar]");
    const box = bar?.getBoundingClientRect();
    const button = buttonRef.current?.getBoundingClientRect();
    if (box && button) setEnd(button.left + box.width > window.innerWidth - 8 && button.right - box.width >= 8);
    (bar?.querySelector<HTMLButtonElement>("[aria-pressed=true]") ?? bar?.querySelector("button"))?.focus();
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }}
      onBlur={(event) => { if (!(event.relatedTarget instanceof Node && rootRef.current?.contains(event.relatedTarget))) setOpen(false); }}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t("chat.react")}
        title={t("chat.react")}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={cn(messageActionClass, (open || picker) && "bg-fill text-ink")}
      >
        <SmilePlus {...ACTION_ICON} aria-hidden="true" />
      </button>
      {open && (
        <ReactionBar
          id={id}
          mine={mine}
          onPick={(emoji) => { react(emoji); close(true); }}
          onMore={() => { setPicker(buttonRef.current!.getBoundingClientRect()); close(true); }}
          className={cn("absolute bottom-full z-40 mb-1 animate-pop-in", end ? "end-0" : "start-0")}
        />
      )}
      {picker && <EmojiPopover anchor={picker} onPick={react} onClose={() => setPicker(null)} />}
    </div>
  );
}

/** How many pills stand in the stack until it is opened by the pointer or the keyboard. A touch screen shows them all. */
const STACKED_PILLS = 3;
const REACTION_EXIT_MS = 200;

interface Pill {
  emoji: string;
  people: string[];
  fresh: boolean;
  leaving?: boolean;
}

/** The pills now, plus those just taken away while they shrink out. */
function usePillsWithExit(pills: Pill[]): Pill[] {
  const drawn = useRef(pills);
  const [leaving, setLeaving] = useState<Pill[]>([]);
  const shown = pills.map((pill) => pill.emoji).join(" ");
  useLayoutEffect(() => {
    const kept = shown.split(" ");
    const gone = drawn.current.filter((before) => !kept.includes(before.emoji));
    if (!gone.length || reducedMotion()) return setLeaving([]);
    setLeaving(gone.map((pill) => ({ ...pill, leaving: true })));
    const timer = setTimeout(() => setLeaving([]), REACTION_EXIT_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  useLayoutEffect(() => { drawn.current = pills; });
  return [...pills, ...leaving.filter((pill) => !pills.some((now) => now.emoji === pill.emoji))];
}

function ReactionPill({ pill, mine, under, onTap }: { pill: Pill; mine: boolean; under: boolean; onTap?: () => void }) {
  const { emoji, people, fresh, leaving } = pill;
  const element = useRef<HTMLButtonElement & HTMLSpanElement>(null);
  const count = useRef(people.length);
  useEffect(() => {
    if (count.current === people.length) return;
    count.current = people.length;
    const pillElement = element.current;
    if (!pillElement) return;
    pillElement.classList.remove("animate-reaction-in", "animate-reaction-bump");
    void pillElement.offsetWidth;
    pillElement.classList.add("animate-reaction-bump");
  }, [people.length]);
  const shared = {
    ref: element,
    title: people.join(", "),
    "aria-label": t("chat.reaction.chip", { reaction: labelOf(emoji), people: people.join(", ") }),
    className: cn(
      "h-7.5 min-w-7.5 shrink-0 items-center justify-center gap-1 rounded-full border-[0.5px] border-line-strong bg-composer px-1.5 text-xl leading-none ring-3 ring-app transition-[margin] duration-base not-first:-ms-4 not-first:group-hover/pills:ms-1 not-first:group-focus-within/pills:ms-1 focus-visible:z-10",
      under ? "hidden group-hover/pills:flex group-focus-within/pills:flex touch:flex" : "flex",
      mine && "border-accent",
      fresh && "animate-reaction-in",
      leaving && "animate-reaction-out",
    ),
  };
  const face = (
    <>
      <span aria-hidden="true">{emoji}</span>
      {people.length > 1 && <span aria-hidden="true" className="text-sm tabular-nums text-ink-secondary">{people.length}</span>}
    </>
  );
  return onTap && !leaving
    ? <button type="button" aria-pressed={mine} onClick={onTap} {...shared}>{face}</button>
    : <span role="img" aria-hidden={leaving || undefined} data-selected={mine || undefined} {...shared}>{face}</span>;
}

/** A bubble that carries reactions keeps this much room above it, since the pills overhang its top. */
export const reactedClass = (message: Message, gap?: RowGap) => message.reactions?.length ? (gap ? REACTED_PADDING[gap] : "pt-6") : undefined;

/** Reaction pills on the top edge of the bubble they are drawn in, over the corner away from its sender. */
export function ReactionChips({ threadId, message, bots = [], align = "start" }: { threadId: string; message: Message; bots?: readonly Bot[]; align?: "start" | "end" }) {
  const { me, mine, react } = useReaction(threadId, message);
  const reactions = message.reactions ?? [];
  const nameOf = (reaction: Entry) => reaction.by === me ? t("chat.you")
    : reaction.name ?? bots.find((bot) => bot.id === reaction.by)?.name ?? t("approval.someone");
  const justNow = Date.now() - 4_000;
  const rank = (emoji: string) => emoji === mine ? -1 : (REACTIONS as readonly string[]).includes(emoji) ? REACTIONS.indexOf(emoji as keyof typeof LABEL) : REACTIONS.length;
  const pills = usePillsWithExit([...new Set(reactions.map((reaction) => reaction.emoji))]
    .sort((a, b) => rank(a) - rank(b))
    .map((emoji): Pill => {
      const chose = reactions.filter((reaction) => reaction.emoji === emoji);
      return { emoji, people: chose.map(nameOf), fresh: chose.some((reaction) => (reaction.at ?? 0) > justNow) };
    }));
  if (!pills.length) return null;
  return (
    <div className={cn("pointer-events-none absolute -top-5.5 z-[1] flex before:grow", align === "end" ? "-start-4 end-0 flex-row-reverse max-sm:-start-2" : "start-0 -end-4 max-sm:-end-2")}>
      <div role="group" aria-label={t("chat.reactions")} className="group/pills pointer-events-auto flex shrink-0">
        {pills.map((pill, index) => (
          <ReactionPill key={pill.emoji} pill={pill} mine={mine === pill.emoji} under={index >= STACKED_PILLS} onTap={isSingleEmoji(pill.emoji) ? () => react(pill.emoji) : undefined} />
        ))}
      </div>
    </div>
  );
}
