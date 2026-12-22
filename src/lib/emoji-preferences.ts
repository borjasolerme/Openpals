import { useSyncExternalStore } from "react";
import { isSingleEmoji, REACTIONS } from "../../shared/reactions";

const KEY = "openpals-emoji";
export const MAX_PINNED_EMOJI = 6;
const MAX_RECENT = 24;
const QUICK_SLOTS = 8;

export interface EmojiPreferences {
  /** The person's own picks, first in the quick bar. */
  pinned: readonly string[];
  /** The last emoji they reacted with, newest first. */
  recent: readonly string[];
}

const emojiList = (value: unknown, max: number): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((one): one is string => typeof one === "string" && isSingleEmoji(one)))].slice(0, max) : [];

function load(): EmojiPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Record<keyof EmojiPreferences, unknown>> | null;
    return { pinned: emojiList(saved?.pinned, MAX_PINNED_EMOJI), recent: emojiList(saved?.recent, MAX_RECENT) };
  } catch {
    return { pinned: [], recent: [] };
  }
}

let current: EmojiPreferences | null = null;
const listeners = new Set<() => void>();

export function emojiPreferences(): EmojiPreferences {
  return current ??= load();
}

function save(next: EmojiPreferences): void {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Blocked or full storage: the choice lasts for this visit.
  }
  for (const listener of listeners) listener();
}

export function rememberEmoji(emoji: string): void {
  const { pinned, recent } = emojiPreferences();
  save({ pinned, recent: [emoji, ...recent.filter((one) => one !== emoji)].slice(0, MAX_RECENT) });
}

/** False when every pin is taken, which leaves the pins as they were. */
export function togglePinnedEmoji(emoji: string): boolean {
  const { pinned, recent } = emojiPreferences();
  const unpin = pinned.includes(emoji);
  if (!unpin && pinned.length >= MAX_PINNED_EMOJI) return false;
  save({ pinned: unpin ? pinned.filter((one) => one !== emoji) : [...pinned, emoji], recent });
  return true;
}

/** The quick bar: what the person pinned, then what they used lately, then the usual reactions while there is room. */
export function quickReactions({ pinned, recent }: EmojiPreferences): string[] {
  return [...new Set([...pinned, ...recent, ...REACTIONS])].slice(0, QUICK_SLOTS);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useEmojiPreferences(): EmojiPreferences {
  return useSyncExternalStore(subscribe, emojiPreferences, emojiPreferences);
}

/** Tests only. */
export function forgetEmojiPreferences(): void {
  current = null;
}
