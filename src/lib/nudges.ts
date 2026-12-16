import { useCallback, useEffect, useState } from "react";
import type { AutomationIdeasState } from "../../shared/automation-ideas";
import type { Nudge, NudgesState } from "../../shared/nudges";
import type { BotAnnouncement } from "@/state/store-types";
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

export function useNudges() {
  const [state, setState] = useState<NudgesState | null>(null);
  const [bots, setBots] = useState<NudgeBotLook[]>([]);
  const [ideas, setIdeas] = useState(0);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [next, list, waiting] = await Promise.all([
        api<NudgesState>("/api/nudges"),
        api<{ bots: NudgeBotLook[] }>("/api/bots?messages=0"),
        api<AutomationIdeasState>("/api/automation-ideas").catch(() => null),
      ]);
      setState(next);
      setBots(list.bots);
      setIdeas(waiting?.ideas.length ?? 0);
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
    todayBridge()?.setCount(state?.enabled ? state.nudges.length : 0);
  }, [state]);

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

  return { state, bots, ideas, error, refresh, done, act, mute, askNow, setBot };
}
