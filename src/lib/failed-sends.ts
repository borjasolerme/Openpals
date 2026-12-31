import { useCallback, useSyncExternalStore, type Dispatch } from "react";
import type { Action } from "@/state/store-types";

const KEY = "openpals-failed-sends";

type SendOf<T extends "send" | "sendGroup"> = Omit<Extract<Action, { type: T }>, "onError"> & { sendId: string; threadId: string };
export type ComposerSend = SendOf<"send"> | SendOf<"sendGroup">;

/** How long a message that never reached the server is still sent by itself. After that it may no longer be what the
 * person wants to say, so it waits for them. */
export const RESEND_WINDOW_MS = 60 * 60_000;

/** `resendUntil`: set while the message may be sent again by itself; the server refused one without it. */
type KeptSend = ComposerSend & { resendUntil?: number };
type SendsByDraft = Record<string, KeptSend[]>;
const NONE: readonly ComposerSend[] = [];

const isKeptSend = (value: unknown): value is KeptSend => {
  const send = value as Partial<KeptSend> | null;
  return typeof send === "object" && send !== null && (send.type === "send" || send.type === "sendGroup")
    && typeof send.sendId === "string" && typeof send.threadId === "string" && typeof send.text === "string"
    && (send.resendUntil === undefined || typeof send.resendUntil === "number");
};

function load(): SendsByDraft {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(Object.entries(saved).flatMap(([draftId, sends]) => {
      const kept = Array.isArray(sends) ? sends.filter(isKeptSend) : [];
      return kept.length ? [[draftId, kept]] : [];
    }));
  } catch {
    return {};
  }
}

let held: SendsByDraft | null = null;
let onlyInMemory = false;
const leavingThisPage = new Set<string>();
let failed: SendsByDraft | null = null;
const resending = new Set<string>();
const listeners = new Set<() => void>();

const current = (): SendsByDraft => held ??= load();

/** Storage is shared by every open window. */
function readAgain(): void {
  if (!onlyInMemory) held = null;
  failed = null;
}

function changed(): void {
  failed = null;
  for (const listener of listeners) listener();
}

function edit(draftId: string, change: (sends: KeptSend[]) => KeptSend[]): void {
  readAgain();
  const { [draftId]: before = [], ...others } = current();
  const sends = change(before);
  held = sends.length ? { ...others, [draftId]: sends } : others;
  try {
    localStorage.setItem(KEY, JSON.stringify(held));
    onlyInMemory = false;
  } catch {
    onlyInMemory = true;
  }
  changed();
}

function keep(draftId: string, send: KeptSend): void {
  edit(draftId, (sends) => sends.some((other) => other.sendId === send.sendId)
    ? sends.map((other) => other.sendId === send.sendId ? send : other)
    : [...sends, send]);
}

/** Messages waiting to be sent again, in the order they were written. One on its way is saved too, but not listed. */
export function failedSends(draftId: string): readonly ComposerSend[] {
  failed ??= Object.fromEntries(Object.entries(current()).map(([id, sends]) => [id, sends.filter((send) => !leavingThisPage.has(send.sendId))]));
  return failed[draftId] ?? NONE;
}

export function forgetFailedSend(draftId: string, sendId: string): void {
  if (current()[draftId]?.some((send) => send.sendId === sendId)) {
    edit(draftId, (sends) => sends.filter((send) => send.sendId !== sendId));
  }
}

type SendOutcome = "accepted" | "refused" | "lost";

function attempt(dispatch: Dispatch<Action>, draftId: string, kept: KeptSend): Promise<SendOutcome> {
  const { resendUntil: _until, ...send } = kept;
  leavingThisPage.add(send.sendId);
  keep(draftId, kept);
  return new Promise((resolve) => {
    dispatch({
      ...send,
      onAccepted: () => {
        leavingThisPage.delete(send.sendId);
        forgetFailedSend(draftId, send.sendId);
        resolve("accepted");
      },
      onError: (lost: boolean) => {
        leavingThisPage.delete(send.sendId);
        keep(draftId, lost ? kept : send);
        resolve(lost ? "lost" : "refused");
      },
    });
  });
}

/** Saves a message, then sends it; it stays under `draftId` until the server has it. The server never delivers one
 * `sendId` twice, so sending it again is safe even when only the answer was lost. */
export function sendOrKeep(dispatch: Dispatch<Action>, draftId: string, send: ComposerSend): void {
  void attempt(dispatch, draftId, { ...send, resendUntil: Date.now() + RESEND_WINDOW_MS });
}

async function resendConversation(dispatch: Dispatch<Action>, draftId: string): Promise<void> {
  if (resending.has(draftId)) return;
  resending.add(draftId);
  try {
    for (;;) {
      const next = (failedSends(draftId) as readonly KeptSend[]).find((send) => (send.resendUntil ?? 0) > Date.now());
      if (!next || await attempt(dispatch, draftId, next) === "lost") return;
    }
  } finally {
    resending.delete(draftId);
  }
}

/** The server can be reached again: what never got there goes now, one at a time in each conversation. */
export function resendLostMessages(dispatch: Dispatch<Action>): void {
  readAgain();
  for (const draftId of Object.keys(current())) void resendConversation(dispatch, draftId);
}

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    readAgain();
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useFailedSends(draftId: string): readonly ComposerSend[] {
  const read = useCallback(() => failedSends(draftId), [draftId]);
  return useSyncExternalStore(subscribe, read, read);
}

/** Tests only: what a page that has just opened knows. */
export function reloadFailedSends(): void {
  held = null;
  failed = null;
  onlyInMemory = false;
  leavingThisPage.clear();
  resending.clear();
}
