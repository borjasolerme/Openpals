import { describe, expect, it } from "vitest";
import { EMPTY_HISTORY, stepHistory, visited } from "./chat-history";

const after = (...ids: string[]) => ids.reduce(visited, EMPTY_HISTORY);
const all = () => true;
const shown = ({ ids, at }: { ids: readonly string[]; at: number }) => ids[at];

describe("back and forward through visited chats", () => {
  it("goes back, forward, and stops at either end", () => {
    const history = after("a", "b", "c");
    const back = stepHistory(history, -1, all);
    expect(shown(back)).toBe("b");
    expect(shown(stepHistory(back, 1, all))).toBe("c");
    expect(stepHistory(history, 1, all)).toBe(history);
    const first = stepHistory(back, -1, all);
    expect(stepHistory(first, -1, all)).toBe(first);
  });

  it("forgets what was ahead once another chat is opened", () => {
    const back = stepHistory(after("a", "b", "c"), -1, all);
    const branched = visited(back, "d");
    expect(branched.ids).toEqual(["a", "b", "d"]);
    expect(stepHistory(branched, 1, all)).toBe(branched);
  });

  it("does not count the chat already open, and steps over one that is gone", () => {
    expect(after("a", "a").ids).toEqual(["a"]);
    expect(shown(stepHistory(after("a", "gone", "c"), -1, (id) => id !== "gone"))).toBe("a");
  });
});
