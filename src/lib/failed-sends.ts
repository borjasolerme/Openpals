import { useCallback, useSyncExternalStore, type Dispatch } from "react";
import type { Action } from "@/state/store-types";

const KEY = "openpals-failed-sends";

type SendOf<T extends "send" | "sendGroup"> = Omit<Extract<Action, { type: T }>, "onError"> & { sendId: string; threadId: string };
export type ComposerSend = SendOf<"send"> | SendOf<"sendGroup">;

type SendsByDraft = Record<string, ComposerSend[]>;
const NONE: readonly ComposerSend[] = [];

const isFailedSend = (value: unknown): value is ComposerSend => {
  const send = value as Partial<ComposerSend> | null;
  return typeof send === "object" && send !== null && (send.type === "send" || send.type === "sendGroup")
    && typeof send.sendId === "string" && typeof send.threadId === "string" && typeof send.text === "string";
};

function load(): SendsByDraft {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(Object.entries(saved).flatMap(([draftId, sends]) => {
      const kept = Array.isArray(sends) ? sends.filter(isFailedSend) : [];
      return kept.length ? [[draftId, kept]] : [];
    }));
  } catch {
    return {};
  }
}

let held: SendsByDraft | null = null;
const listeners = new Set<() => void>();
const current = (): SendsByDraft => held ??= load();

function put(draftId: string, sends: ComposerSend[]): void {
  const { [draftId]: _before, ...others } = current();
  held = sends.length ? { ...others, [draftId]: sends } : others;
  try {
    localStorage.setItem(KEY, JSON.stringify(held));
  } catch {
    // Blocked or full storage: the message is kept until the page closes.
  }
  for (const listener of listeners) listener();
}

export function failedSends(draftId: string): readonly ComposerSend[] {
  return current()[draftId] ?? NONE;
}

export function forgetFailedSend(draftId: string, sendId: string): void {
  if (failedSends(draftId).some((send) => send.sendId === sendId)) {
    put(draftId, failedSends(draftId).filter((send) => send.sendId !== sendId));
  }
}

/** Sends a message; if it fails, the message waits under `draftId` to be sent again. The server never delivers one
 * `sendId` twice, so sending it again is safe even when only the answer was lost. */
export function sendOrKeep(dispatch: Dispatch<Action>, draftId: string, send: ComposerSend): void {
  forgetFailedSend(draftId, send.sendId);
  dispatch({
    ...send,
    onError: () => put(draftId, [...failedSends(draftId).filter((other) => other.sendId !== send.sendId), send]),
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useFailedSends(draftId: string): readonly ComposerSend[] {
  const read = useCallback(() => failedSends(draftId), [draftId]);
  return useSyncExternalStore(subscribe, read, read);
}

/** Tests only. */
export function reloadFailedSends(): void {
  held = null;
}
