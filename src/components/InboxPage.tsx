import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import type { AutomationIdeasState } from "../../shared/automation-ideas";
import type { InboxItem } from "../../shared/inbox";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { doneInInbox, inboxBridge, needsYouCount, useInbox } from "@/lib/inbox";
import { api } from "@/state/api";
import { InboxList, type InboxListProps } from "./InboxList";

const FOOT_ROW = "flex w-full items-center gap-2.5 px-4 py-2.5 text-start text-base outline-none hover:bg-menu-hover focus-visible:bg-menu-hover";

/** What the menu bar window shows beside the inbox: the bots' faces and how many automation ideas wait. */
function useSurroundings(items: readonly InboxItem[] | null) {
  const [bots, setBots] = useState<InboxListProps["bots"]>([]);
  const [ideas, setIdeas] = useState(0);
  useEffect(() => {
    api<{ bots: InboxListProps["bots"] }>("/api/bots?messages=0").then((list) => setBots(list.bots), () => {});
    api<AutomationIdeasState>("/api/automation-ideas").then((state) => setIdeas(state.ideas.length), () => {});
  }, [items]);
  return { bots, ideas };
}

/** The inbox in the menu bar's window. */
export function InboxPage() {
  const { items, error } = useInbox();
  const { bots, ideas } = useSurroundings(items);
  const card = useRef<HTMLDivElement>(null);
  const bridge = inboxBridge();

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
  useEffect(() => { bridge?.setCount(Math.min(needsYouCount(items), 99)); }, [bridge, items]);

  const openApp = () => (bridge ? bridge.openApp() : location.assign("/"));
  const openIdeas = () => (bridge ? bridge.openIdeas() : location.assign("/"));
  const open = (item: InboxItem) => (bridge ? bridge.openThread(item.botId, item.threadId, item.messageId) : location.assign("/"));

  return (
    <div className={cn(!bridge && "p-2")}>
      <div className={cn("w-full", bridge ? "max-h-dvh overflow-y-auto bg-menu" : "ui-modal max-w-90 overflow-hidden shadow-lg")}>
        <div ref={card}>
          {items?.length
            ? <div className="px-1.5 pb-1.5"><InboxList items={items} bots={bots} now={Date.now()} onOpen={open} onDone={(item) => void doneInInbox(item)} /></div>
            : <p className="px-4 py-3.5 text-base text-ink-secondary">{error ? t("inbox.error") : items ? t("inbox.empty") : t("inbox.loading")}</p>}
          <div className="ui-modal-divider" />
          {ideas > 0 && (
            <button type="button" onClick={openIdeas} className={cn(FOOT_ROW, "text-ink")}>
              <Sparkles aria-hidden="true" size={15} className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate">{ideas === 1 ? t("inbox.ideasOne") : t("inbox.ideasMany", { count: ideas })}</span>
              <ChevronRight aria-hidden="true" size={15} className="shrink-0 text-ink-tertiary" />
            </button>
          )}
          <button type="button" onClick={openApp} className={cn(FOOT_ROW, "text-ink-secondary")}>{t("inbox.openApp")}</button>
        </div>
      </div>
    </div>
  );
}
