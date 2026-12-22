import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useDraftPreview } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { useStoreSelector } from "@/state/store-select";
import type { Bot, Group } from "@/state/store-types";
import { BotAvatar } from "./Avatar";
import { sidebarBotStatus } from "./SidebarBotActivity";
import { botDraftId, useVisibleMessages } from "./SidebarBotRow";
import { groupDraftId, useGroupMembers } from "./SidebarGroupRow";
import { StackedMascots } from "./StackedMascots";
import { botPreview, groupPreview, waitingPreview } from "./sidebar-preview";

const OPEN_MS = 250;
const CLOSE_MS = 100;
const GAP = 8;

type Peek = { id: string; anchor: HTMLElement };

const peekable = (target: EventTarget) => (target instanceof Element ? target.closest<HTMLElement>("[data-sidebar-peek]") : null);

/** Which tile or rail avatar the pointer rests on, or the keyboard reached: the ones whose last message has no room of
 * its own. Spread the handlers on what holds them. */
export function useSidebarPeek(disabled: boolean) {
  const [peek, setPeek] = useState<Peek | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const next = (anchor: HTMLElement | null, delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPeek(anchor && { id: anchor.dataset.sidebarItem ?? "", anchor }), delay);
  };
  const close = () => {
    clearTimeout(timer.current);
    setPeek(null);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (disabled) close(); }, [disabled]);
  return {
    peek: disabled ? null : peek,
    handlers: {
      onPointerOver: (event: PointerEvent) => {
        if (disabled || event.pointerType === "touch") return;
        const anchor = peekable(event.target);
        if (anchor || peek) next(anchor, anchor ? OPEN_MS : CLOSE_MS);
      },
      onPointerLeave: () => next(null, CLOSE_MS),
      onPointerDownCapture: close,
      onFocus: (event: FocusEvent) => {
        const anchor = peekable(event.target);
        if (!disabled && anchor?.matches(":focus-visible")) next(anchor, OPEN_MS);
      },
      onBlur: () => next(null, CLOSE_MS),
    },
  };
}

export function BotPeekCard({ peek }: { peek: Peek | null }) {
  const item = useStoreSelector((s) => peek && (s.bots.find((bot) => bot.id === peek.id) ?? s.groups.find((group) => group.id === peek.id)));
  if (!peek || !item) return null;
  return "memberIds" in item ? <GroupPeek anchor={peek.anchor} group={item} /> : <BotPeek anchor={peek.anchor} bot={item} />;
}

function BotPeek({ anchor, bot }: { anchor: HTMLElement; bot: Bot }) {
  const { instances, pendingQueued, selected } = useStoreSelector(
    (s) => ({ instances: s.instances, pendingQueued: s.pendingQueued, selected: s.activeView === "chat" && s.selectedId === bot.id }),
    (a, b) => a.instances === b.instances && a.pendingQueued === b.pendingQueued && a.selected === b.selected,
  );
  const advanced = useAdvancedMode();
  const visible = useVisibleMessages(bot);
  const draft = useDraftPreview(botDraftId(bot, selected));
  const { waiting, working } = sidebarBotStatus(bot, pendingQueued);
  const line = waiting ? waitingPreview(visible)
    : !working && draft ? t("sidebar.preview.draft", { text: draft })
      : botPreview(bot, visible, instances, advanced) || t("sidebar.preview.noMessages");
  return (
    <PeekSurface anchor={anchor} name={bot.name} line={line} waiting={waiting} dot={waiting ? "bg-(--color-warning-dot)" : working ? "bg-success" : null}
      avatar={<BotAvatar bot={bot} state="idle" size={18} animated={false} />} />
  );
}

function GroupPeek({ anchor, group }: { anchor: HTMLElement; group: Group }) {
  const { bots, instances, selected } = useStoreSelector(
    (s) => ({ bots: s.bots, instances: s.instances, selected: s.activeView === "chat" && s.selectedId === group.id }),
    (a, b) => a.bots === b.bots && a.instances === b.instances && a.selected === b.selected,
  );
  const advanced = useAdvancedMode();
  const draft = useDraftPreview(groupDraftId(group, selected));
  return (
    <PeekSurface anchor={anchor} name={group.name} line={draft ? t("sidebar.preview.draft", { text: draft }) : groupPreview(group, bots, instances, advanced)}
      avatar={<StackedMascots members={useGroupMembers(group)} />} />
  );
}

function PeekSurface({ anchor, avatar, name, line, waiting = false, dot = null }: {
  anchor: HTMLElement;
  avatar: React.ReactNode;
  name: string;
  line: string;
  waiting?: boolean;
  dot?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const box = anchor.getBoundingClientRect();
    const rtl = document.documentElement.dir === "rtl";
    const top = Math.max(GAP, Math.min(box.top + box.height / 2 - card.offsetHeight / 2, window.innerHeight - card.offsetHeight - GAP));
    card.style.left = `${rtl ? box.left - GAP - card.offsetWidth : box.right + GAP}px`;
    card.style.top = `${top}px`;
  });
  return createPortal(
    <div ref={ref} aria-hidden="true" data-sidebar-peek-card="" className="pointer-events-none fixed z-50 w-65 animate-fade-in rounded-xl bg-composer p-2.5 shadow-popup ring-[0.5px] ring-line motion-reduce:animate-none">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="flex shrink-0">{avatar}</span>
        {dot && <span className={cn("size-1.5 shrink-0 rounded-full", dot)} />}
        <span dir="auto" className="min-w-0 truncate text-base font-medium text-ink">{name}</span>
      </div>
      <p dir="auto" className={cn("mt-1 line-clamp-2 break-words text-base", waiting ? "text-warning" : "text-ink-secondary")}>{line}</p>
    </div>,
    document.body,
  );
}
