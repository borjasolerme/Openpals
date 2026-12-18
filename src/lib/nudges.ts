import { useCallback, useEffect, useState } from "react";
import type { AutomationIdeasState } from "../../shared/automation-ideas";
import type { Nudge, NudgesState } from "../../shared/nudges";
import type { NeedsYouItem } from "../../shared/today";
import type { Bot, BotAnnouncement } from "@/state/store-types";
import { api } from "@/state/api";

const POLL_MS = 30_000;

export interface TodayBridge {
  setCount(count: number): void;
  openThread(botId: string, threadId: string): void;
  openApp(): void;
  openIdeas(): void;
  resize(height: number): void;
}

export function todayBridge(): TodayBridge | null {
  return (window as typeof window & { openpalsToday?: TodayBridge }).openpalsToday ?? null;
}

export type NudgeBotLook = Pick<BotAnnouncement, "id" | "name" | "color" | "avatarUrl" | "avatarCrop" | "avatarZoom" | "avatarFocusX" | "avatarFocusY" | "mascotBody" | "mascotFaceColor">;
type ListedBot = NudgeBotLook & Pick<Bot, "threadId" | "activity" | "tasks">;

/** A conversation that waits on the person: its bot, and what it waits for in the person's words, or the kind. */
export interface WaitingRow {
  botId: string;
  threadId: string;
  at: number;
  text?: string;
  kind: "reply" | "signed-out" | "place";
}

/** What waits on the person, newest first and one row per conversation: the open questions, sign-ins and broken
 * connections the server lists, and every chat resting on them. */
export function waitingRows(items: readonly NeedsYouItem[], bots: readonly ListedBot[]): WaitingRow[] {
  const rows = new Map<string, WaitingRow>();
  const add = (row: WaitingRow) => { if (!rows.has(row.threadId)) rows.set(row.threadId, row); };
  for (const item of [...items].sort((a, b) => b.at - a.at)) {
    const botId = "botId" in item ? item.botId : item.botIds[0];
    if (!botId || !item.threadId) continue;
    if (item.kind === "question") add({ botId, threadId: item.threadId, at: item.at, text: item.text, kind: "reply" });
    else if (item.kind === "connection") add({ botId, threadId: item.threadId, at: item.at, text: `${item.app}: ${item.text}`, kind: "reply" });
    else if (item.kind === "usage-limit") add({ botId, threadId: item.threadId, at: item.at, text: item.text, kind: "reply" });
    else if (item.kind === "signed-out") add({ botId, threadId: item.threadId, at: item.at, kind: "signed-out" });
    else add({ botId, threadId: item.threadId, at: item.at, kind: "place" });
  }
  for (const bot of bots) {
    if (bot.activity === "waiting-on-you") add({ botId: bot.id, threadId: bot.threadId, at: 0, kind: "reply" });
    for (const task of bot.tasks ?? []) {
      if (task.activity === "waiting-on-you" && !task.archivedAt) add({ botId: bot.id, threadId: task.threadId, at: 0, ...(task.title ? { text: task.title } : {}), kind: "reply" });
    }
  }
  return [...rows.values()];
}

export function useNudges() {
  const [state, setState] = useState<NudgesState | null>(null);
  const [bots, setBots] = useState<ListedBot[]>([]);
  const [waiting, setWaiting] = useState<WaitingRow[]>([]);
  const [ideas, setIdeas] = useState(0);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [next, list, ideasState, needsYou] = await Promise.all([
        api<NudgesState>("/api/nudges"),
        api<{ bots: ListedBot[] }>("/api/bots?messages=0"),
        api<AutomationIdeasState>("/api/automation-ideas").catch(() => null),
        api<{ items: NeedsYouItem[] }>("/api/needs-you").catch(() => ({ items: [] })),
      ]);
      setState(next);
      setBots(list.bots);
      setIdeas(ideasState?.ideas.length ?? 0);
      setWaiting(waitingRows(needsYou.items, list.bots));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    todayBridge()?.setCount((state?.enabled ? state.nudges.length : 0) + waiting.length);
  }, [state, waiting]);

  const post = useCallback(async (path: string, body: unknown) => {
    setState(await api<NudgesState>(path, { method: "POST", body: JSON.stringify(body) }));
  }, []);

  const done = useCallback((nudge: Nudge) => post(`/api/nudges/${encodeURIComponent(nudge.id)}`, { action: "done" }), [post]);
  const act = useCallback(async (nudge: Nudge) => {
    if (nudge.prompt) await api(`/api/bots/${encodeURIComponent(nudge.botId)}/messages`, { method: "POST", body: JSON.stringify({ text: nudge.prompt, threadId: nudge.threadId }) });
    await done(nudge);
  }, [done]);
  const mute = useCallback(() => post("/api/nudges/mute", {}), [post]);
  const askNow = useCallback(() => post("/api/nudges/plan", {}), [post]);
  const setBot = useCallback((botId: string, on: boolean) => post(`/api/nudges/bots/${encodeURIComponent(botId)}`, { on }), [post]);

  return { state, bots, waiting, ideas, error, refresh, done, act, mute, askNow, setBot };
}
