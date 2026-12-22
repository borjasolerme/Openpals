import { useSyncExternalStore } from "react";

export type ToastTone = "neutral" | "success" | "danger";

export interface ToastInput {
  text: string;
  tone?: ToastTone;
  /** What the person can still do about it, as Undo. The toast then stays longer and sits over the page's middle. */
  action?: { label: string; onClick: () => void };
}

export interface Toast extends ToastInput {
  id: number;
  duration: number;
}

const SHORT_MS = 5_000;
const LONG_MS = 12_000;
/** A sentence takes longer to read than "Saved". */
const LONG_TEXT = 80;
const MOST_SHOWN = 3;

let shown: readonly Toast[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function show(next: readonly Toast[]) {
  shown = next;
  for (const listener of listeners) listener();
}

/** Confirms something in a corner card that leaves by itself. An error that has to be read stays in place as a `Banner`. */
export function toast(input: ToastInput): number {
  const id = ++lastId;
  const duration = input.action || input.tone === "danger" || input.text.length > LONG_TEXT ? LONG_MS : SHORT_MS;
  show([...shown.filter((other) => other.text !== input.text), { ...input, id, duration }].slice(-MOST_SHOWN));
  return id;
}

export function toastError(cause: unknown): number {
  return toast({ tone: "danger", text: cause instanceof Error ? cause.message : String(cause) });
}

export function dismissToast(id: number): void {
  if (shown.some((entry) => entry.id === id)) show(shown.filter((entry) => entry.id !== id));
}

export function currentToasts(): readonly Toast[] {
  return shown;
}

export function useToasts(): readonly Toast[] {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, currentToasts, currentToasts);
}
