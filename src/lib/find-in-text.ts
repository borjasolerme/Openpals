export interface TextMatch { start: number; end: number }

export const FIND_MAX_MATCHES = 5000;

/** Lower case with every whitespace character as one space, the same length as `text` so offsets carry over. */
export function foldForFind(text: string): string {
  const spaced = text.replace(/\s/g, " ");
  const lowered = spaced.toLowerCase();
  if (lowered.length === spaced.length) return lowered;
  let folded = "";
  for (const character of spaced) {
    const lower = character.toLowerCase();
    folded += lower.length === character.length ? lower : character;
  }
  return folded;
}

/** Every place `query` appears in `text`, ignoring case and the kind of whitespace, left to right without overlap. */
export function findMatches(text: string, query: string, limit = FIND_MAX_MATCHES): TextMatch[] {
  const needle = foldForFind(query);
  if (!needle.trim()) return [];
  const haystack = foldForFind(text);
  const matches: TextMatch[] = [];
  for (let start = haystack.indexOf(needle); start !== -1 && matches.length < limit; start = haystack.indexOf(needle, start + needle.length)) {
    matches.push({ start, end: start + needle.length });
  }
  return matches;
}

export function stepMatch(index: number, count: number, direction: 1 | -1): number {
  if (count <= 0) return 0;
  return (index + direction + count) % count;
}

/** Which part holds the match at `index`, given how many matches each part has, and its place within that part. */
export function locateMatch(counts: readonly number[], index: number): { part: number; local: number } | null {
  let before = 0;
  for (let part = 0; part < counts.length; part += 1) {
    const count = counts[part]!;
    if (index < before + count) return index < before ? null : { part, local: index - before };
    before += count;
  }
  return null;
}
