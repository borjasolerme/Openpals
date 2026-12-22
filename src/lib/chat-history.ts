/** The chats visited, oldest first, and where in them the person is. */
export interface ChatHistory { ids: readonly string[]; at: number }

export const EMPTY_HISTORY: ChatHistory = { ids: [], at: -1 };
const LONGEST = 100;

/** After opening `id` by any other way than back and forward: what was ahead is forgotten. */
export function visited(history: ChatHistory, id: string): ChatHistory {
  if (history.ids[history.at] === id) return history;
  const ids = [...history.ids.slice(0, history.at + 1), id].slice(-LONGEST);
  return { ids, at: ids.length - 1 };
}

/** One step back (-1) or forward (1), over chats that are gone; the same history when there is nothing that way. */
export function stepHistory(history: ChatHistory, step: -1 | 1, exists: (id: string) => boolean): ChatHistory {
  const current = history.ids[history.at];
  for (let at = history.at + step; at >= 0 && at < history.ids.length; at += step) {
    const id = history.ids[at]!;
    if (id !== current && exists(id)) return { ...history, at };
  }
  return history;
}
