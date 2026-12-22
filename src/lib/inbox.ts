import { useEffect, useSyncExternalStore } from "react";
import type { InboxItem, InboxState } from "../../shared/inbox";
import { api } from "@/state/api";

const POLL_MS = 30_000;

interface Inbox {
  /** Null until the server has answered. */
  items: InboxItem[] | null;
  error: string;
}

let inbox: Inbox = { items: null, error: "" };
const listeners = new Set<() => void>();
let timer: number | undefined;

function show(next: Inbox): void {
  inbox = next;
  for (const listener of listeners) listener();
}

export async function refreshInbox(): Promise<void> {
  try {
    show({ items: (await api<InboxState>("/api/inbox")).items, error: "" });
  } catch (cause) {
    show({ ...inbox, error: cause instanceof Error ? cause.message : String(cause) });
  }
}

/** Takes a row out at once; one the server would not take out comes back. */
export async function doneInInbox(item: InboxItem): Promise<void> {
  show({ ...inbox, items: inbox.items?.filter((candidate) => candidate.id !== item.id) ?? null });
  try {
    show({ items: (await api<InboxState>(`/api/inbox/${encodeURIComponent(item.id)}/done`, { method: "POST" })).items, error: "" });
  } catch {
    await refreshInbox();
  }
}

const onFocus = () => void refreshInbox();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    timer = window.setInterval(() => void refreshInbox(), POLL_MS);
    window.addEventListener("focus", onFocus);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    window.clearInterval(timer);
    window.removeEventListener("focus", onFocus);
  };
}

/** The person's inbox, asked for again when `changes` does. */
export function useInbox(changes?: unknown): Inbox {
  const value = useSyncExternalStore(subscribe, () => inbox, () => inbox);
  useEffect(() => void refreshInbox(), [changes]);
  return value;
}

export const needsYouCount = (items: readonly InboxItem[] | null): number => items?.filter((item) => item.needsYou).length ?? 0;

/** The menu bar window's bridge to the desktop app. */
export interface InboxBridge {
  setCount(count: number): void;
  openThread(botId: string, threadId: string, messageId?: string): void;
  openApp(): void;
  openIdeas(): void;
  resize(height: number): void;
}

export function inboxBridge(): InboxBridge | null {
  return (window as typeof window & { openpalsToday?: InboxBridge }).openpalsToday ?? null;
}
