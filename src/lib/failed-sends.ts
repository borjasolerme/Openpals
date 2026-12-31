import { useCallback, useSyncExternalStore, type Dispatch } from "react";
import type { Action } from "@/state/store-types";

const KEY = "openpals-failed-sends";

type SendOf<T extends "send" | "sendGroup"> = Omit<Extract<Action, { type: T }>, "onError"> & { sendId: string; threadId: string };
export type ComposerSend = SendOf<"send"> | SendOf<"sendGroup">;

/** How long a message that never reached the server is still sent by itself. After that it may no longer be what the
 * person wants to say, so it waits for them. */
export const RESEND_WINDOW_MS = 60 * 60_000;

/** A page renews its claim on a message it is sending this often, and a claim not renewed for `CLAIM_MS` means the page
 * is gone. Not a Web Lock: browsers offer those only over https or on localhost, and Openpals is also opened at plain
 * http addresses. */
const CLAIM_RENEW_MS = 5_000;
const CLAIM_MS = 20_000;

/** `resendUntil`: set while the message may be sent again by itself; the server refused one without it.
 * `claimedUntil`: set while a page is sending it; in the past, that page closed before it knew the outcome. */
type KeptSend = ComposerSend & { resendUntil?: number; claimedUntil?: number };
type SendsByDraft = Record<string, KeptSend[]>;
const NONE: readonly ComposerSend[] = [];

const isKeptSend = (value: unknown): value is KeptSend => {
  const send = value as Partial<KeptSend> | null;
  return typeof send === "object" && send !== null && (send.type === "send" || send.type === "sendGroup")
    && typeof send.sendId === "string" && typeof send.threadId === "string" && typeof send.text === "string"
    && (send.resendUntil === undefined || typeof send.resendUntil === "number")
    && (send.claimedUntil === undefined || typeof send.claimedUntil === "number");
};

const claimed = (send: KeptSend): boolean => {
  const left = (send.claimedUntil ?? 0) - Date.now();
  return left > 0 && left <= CLAIM_MS;
};
const abandoned = (send: KeptSend): boolean => send.claimedUntil !== undefined && !claimed(send);

function unclaimed(send: KeptSend): KeptSend {
  const { claimedUntil: _claimedUntil, ...rest } = send;
  return rest;
}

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
/** sendId to draftId, for what this page is sending. */
const leavingThisPage = new Map<string, string>();
let renewing: ReturnType<typeof setInterval> | null = null;
let claimEnds: ReturnType<typeof setTimeout> | null = null;
let resendWith: Dispatch<Action> | null = null;
let failed: SendsByDraft | null = null;
const resending = new Set<string>();
const listeners = new Set<() => void>();

const current = (): SendsByDraft => held ??= load();
const leavingAnotherPage = (send: KeptSend): boolean => claimed(send) && !leavingThisPage.has(send.sendId);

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

/** Messages waiting to be sent again, in the order they were written. One on its way, from this page or another, is saved
 * too, but not listed. */
export function failedSends(draftId: string): readonly ComposerSend[] {
  failed ??= Object.fromEntries(Object.entries(current()).flatMap(([id, sends]) => {
    const waiting = sends.filter((send) => !leavingThisPage.has(send.sendId) && !claimed(send));
    return waiting.length ? [[id, waiting]] : [];
  }));
  return failed[draftId] ?? NONE;
}

function claimMine(claimedUntil: number): void {
  for (const draftId of new Set(leavingThisPage.values())) {
    edit(draftId, (sends) => sends.map((send) => leavingThisPage.has(send.sendId) ? { ...send, claimedUntil } : send));
  }
}

function startLeaving(draftId: string, sendId: string): void {
  leavingThisPage.set(sendId, draftId);
  renewing ??= setInterval(() => claimMine(Date.now() + CLAIM_MS), CLAIM_RENEW_MS);
}

function stopLeaving(sendId: string): void {
  leavingThisPage.delete(sendId);
  if (leavingThisPage.size || !renewing) return;
  clearInterval(renewing);
  renewing = null;
}

export function forgetFailedSend(draftId: string, sendId: string): void {
  if (current()[draftId]?.some((send) => send.sendId === sendId)) {
    edit(draftId, (sends) => sends.filter((send) => send.sendId !== sendId));
  }
}

type SendOutcome = "accepted" | "refused" | "lost";

function attempt(dispatch: Dispatch<Action>, draftId: string, kept: KeptSend): Promise<SendOutcome> {
  const waiting = unclaimed(kept);
  const { resendUntil: _resendUntil, ...send } = waiting;
  startLeaving(draftId, send.sendId);
  keep(draftId, { ...kept, claimedUntil: Date.now() + CLAIM_MS });
  return new Promise((resolve) => {
    dispatch({
      ...send,
      onAccepted: () => {
        stopLeaving(send.sendId);
        forgetFailedSend(draftId, send.sendId);
        resolve("accepted");
      },
      onError: (lost: boolean) => {
        stopLeaving(send.sendId);
        keep(draftId, lost ? waiting : send);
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

async function resendConversation(dispatch: Dispatch<Action>, draftId: string, wanted: (send: KeptSend) => boolean): Promise<void> {
  if (resending.has(draftId)) return;
  resending.add(draftId);
  const mayGo = (send: KeptSend) => !leavingThisPage.has(send.sendId) && (send.resendUntil ?? 0) > Date.now() && wanted(send);
  try {
    for (;;) {
      const next = current()[draftId]?.find((send) => leavingAnotherPage(send) || mayGo(send));
      if (!next || leavingAnotherPage(next)) return;
      if (await attempt(dispatch, draftId, next) === "lost") {
        edit(draftId, (sends) => sends.map((send) => abandoned(send) ? unclaimed(send) : send));
        return;
      }
    }
  } finally {
    resending.delete(draftId);
  }
}

function resend(wanted: (send: KeptSend) => boolean): void {
  if (!resendWith) return;
  for (const draftId of Object.keys(current())) void resendConversation(resendWith, draftId, wanted);
}

/** A page that crashed says nothing, so this one looks again when the first claim of another would end. */
function watchClaims(): void {
  if (claimEnds) clearTimeout(claimEnds);
  const ends = Object.values(current()).flat().filter(leavingAnotherPage).map((send) => send.claimedUntil ?? 0);
  claimEnds = ends.length ? setTimeout(lookAgain, Math.min(...ends) - Date.now()) : null;
}

/** Shows what other pages saved, and sends what one that is gone left unfinished. */
function lookAgain(): void {
  readAgain();
  changed();
  resend(abandoned);
  watchClaims();
}

/** The server can be reached again: what never got there goes now, one at a time in each conversation. */
export function resendLostMessages(dispatch: Dispatch<Action>): void {
  resendWith = dispatch;
  readAgain();
  resend(() => true);
  watchClaims();
}

if (typeof window !== "undefined") {
  window.addEventListener?.("storage", (event) => { if (event.key === KEY) lookAgain(); });
  window.addEventListener?.("pagehide", () => claimMine(0));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  watchClaims();
  return () => { listeners.delete(listener); };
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
  resendWith = null;
  if (renewing) clearInterval(renewing);
  if (claimEnds) clearTimeout(claimEnds);
  renewing = null;
  claimEnds = null;
  leavingThisPage.clear();
  resending.clear();
}
