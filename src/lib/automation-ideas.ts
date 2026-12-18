import { useCallback, useEffect, useState } from "react";
import type { AutomationIdeaDecision, AutomationIdeasState } from "../../shared/automation-ideas";
import { api } from "@/state/api";

const OPEN_EVENT = "openpals:automation-ideas-open";
const STATE_EVENT = "openpals:automation-ideas-state";
const SEEN_KEY = "openpals.automationIdeas.seenBatch";

export function openAutomationIdeas(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function automationIdeasArrived(state: AutomationIdeasState): void {
  window.dispatchEvent(new CustomEvent<AutomationIdeasState>(STATE_EVENT, { detail: state }));
}

function seenBatch(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

function markSeen(batchId: string | null): void {
  if (!batchId) return;
  try {
    localStorage.setItem(SEEN_KEY, batchId);
  } catch {}
}

export function useAutomationIdeas() {
  const [state, setState] = useState<AutomationIdeasState | null>(null);
  const [open, setOpen] = useState(false);

  const take = useCallback((next: AutomationIdeasState) => {
    setState(next);
    if (next.ideas.length && next.batchId && next.batchId !== seenBatch()) setOpen(true);
  }, []);

  useEffect(() => {
    let alive = true;
    api<AutomationIdeasState>("/api/automation-ideas", { background: true }).then((next) => { if (alive) take(next); }, () => {});
    const onState = (event: Event) => take((event as CustomEvent<AutomationIdeasState>).detail);
    const onOpen = () => {
      api<AutomationIdeasState>("/api/automation-ideas", { background: true }).then((next) => {
        if (!alive) return;
        setState(next);
        setOpen(true);
      }, () => { if (alive) setOpen(true); });
    };
    window.addEventListener(STATE_EVENT, onState);
    window.addEventListener(OPEN_EVENT, onOpen);
    const fromMenuBar = window.ogb?.onOpenAutomationIdeas?.(onOpen);
    return () => {
      alive = false;
      fromMenuBar?.();
      window.removeEventListener(STATE_EVENT, onState);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [take]);

  const close = useCallback(() => {
    markSeen(state?.batchId ?? null);
    setOpen(false);
  }, [state?.batchId]);

  const decide = useCallback(async (id: string, decision: AutomationIdeaDecision) => {
    const next = await api<AutomationIdeasState>(`/api/automation-ideas/${encodeURIComponent(id)}`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    });
    setState(next);
  }, []);

  return { state, open, close, decide };
}

const REVIEW_POLL_MS = 2_000;
const REVIEW_WAIT_MS = 15 * 60_000;

export async function reviewAutomationIdeasNow(): Promise<AutomationIdeasState> {
  let state = await api<AutomationIdeasState>("/api/automation-ideas/review", { method: "POST", body: "{}" });
  const until = Date.now() + REVIEW_WAIT_MS;
  while (state.reviewing && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, REVIEW_POLL_MS));
    state = await api<AutomationIdeasState>("/api/automation-ideas");
  }
  return state;
}
