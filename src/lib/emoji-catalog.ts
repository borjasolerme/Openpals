import { isSingleEmoji } from "../../shared/reactions";
import { EMOJI_NAMES } from "./emoji-names";

export type EmojiGroupId = keyof typeof EMOJI_NAMES | "flags";

export interface EmojiEntry {
  emoji: string;
  name: string;
}

export interface EmojiGroup {
  id: EmojiGroupId;
  entries: readonly EmojiEntry[];
}

const REGIONAL_A = 0x1f1e6;

function flagEntries(locale: string): EmojiEntry[] {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const flags: EmojiEntry[] = [];
  for (let first = 0; first < 26; first++) {
    for (let second = 0; second < 26; second++) {
      const emoji = String.fromCodePoint(REGIONAL_A + first, REGIONAL_A + second);
      const region = String.fromCharCode(65 + first, 65 + second);
      const name = names.of(region);
      if (isSingleEmoji(emoji) && name && name !== region) flags.push({ emoji, name });
    }
  }
  return flags.sort((a, b) => a.name.localeCompare(b.name, locale));
}

function namedEntries(lines: string): EmojiEntry[] {
  return lines.trim().split("\n").map((line) => {
    const space = line.indexOf(" ");
    return { emoji: line.slice(0, space), name: line.slice(space + 1) };
  });
}

/** Every emoji the picker offers. Names are English, except a flag's, which is its country's name in `locale`. */
export function emojiCatalog(locale: string): EmojiGroup[] {
  const named = (Object.keys(EMOJI_NAMES) as (keyof typeof EMOJI_NAMES)[])
    .map((id): EmojiGroup => ({ id, entries: namedEntries(EMOJI_NAMES[id]) }));
  return [...named, { id: "flags", entries: flagEntries(locale) }];
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The emoji whose name has a word starting with each word typed; the ones whose name starts with the query come first. */
export function searchEmoji(groups: readonly EmojiGroup[], query: string): EmojiEntry[] {
  const wanted = plain(query).split(/\s+/).filter(Boolean);
  if (!wanted.length) return [];
  const found = groups.flatMap((group) => group.entries).filter((entry) => {
    const words = plain(entry.name).split(/\s+/);
    return entry.emoji === query.trim() || wanted.every((part) => words.some((word) => word.startsWith(part)));
  });
  const leads = (entry: EmojiEntry) => plain(entry.name).startsWith(wanted[0]!) ? 0 : 1;
  return found.sort((a, b) => leads(a) - leads(b));
}
