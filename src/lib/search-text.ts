export type MatchRange = readonly [start: number, end: number];
export interface TextMatch { score: number; ranges: MatchRange[] }

const NAME_START = 0;
const WORD_START = 1;
const INSIDE = 2;
const KEYWORD = 3;

const isWordCharacter = (character: string) => /[\p{L}\p{N}]/u.test(character);

/** Lower case without accents or punctuation, and where each character came from. */
function fold(text: string): { folded: string; from: number[] } {
  let folded = "";
  const from: number[] = [];
  let index = 0;
  for (const character of text) {
    const base = character.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    for (const part of base) {
      const kept = isWordCharacter(part) ? part : " ";
      folded += kept;
      for (let unit = 0; unit < kept.length; unit++) from.push(index);
    }
    index += character.length;
  }
  from.push(text.length);
  return { folded, from };
}

/** What was typed as the words to look for. */
export function searchWords(query: string): string[] {
  return fold(query).folded.split(" ").filter(Boolean);
}

/** `name` and `keywords` against every word of the search, in any order; null when one is nowhere. A lower score is a
 * better match, and `ranges` are the parts of `name` that matched. */
export function matchText(words: readonly string[], name: string, keywords = ""): TextMatch | null {
  if (!words.length) return { score: 0, ranges: [] };
  const { folded, from } = fold(name);
  const extra = fold(keywords).folded;
  let score = 0;
  const ranges: MatchRange[] = [];
  for (const word of words) {
    const inWords = ` ${folded}`.indexOf(` ${word}`);
    const at = inWords >= 0 ? inWords : folded.indexOf(word);
    if (at >= 0) {
      score += at === 0 ? NAME_START : inWords >= 0 ? WORD_START : INSIDE;
      ranges.push([from[at]!, from[at + word.length]!]);
    } else if (extra.includes(word)) score += KEYWORD;
    else return null;
  }
  return { score: score / words.length, ranges: ranges.sort((a, b) => a[0] - b[0]) };
}

/** The items that match, best first, each with how it did; as they were with nothing to look for. */
export function rankMatches<T>(items: readonly T[], words: readonly string[], text: (item: T) => { name: string; keywords?: string }): Array<{ item: T; match: TextMatch }> {
  return items
    .flatMap((item) => {
      const { name, keywords } = text(item);
      const match = matchText(words, name, keywords);
      return match ? [{ item, match }] : [];
    })
    .sort((a, b) => a.match.score - b.match.score);
}
