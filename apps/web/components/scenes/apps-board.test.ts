import { describe, expect, it } from "vitest";
import { LOGOS } from "../Logo";
import { DEMO, FREE, give, spotOf, START } from "./apps-board";

describe("the apps board", () => {
  it("has a logo for every app", () => {
    expect(START.filter(({ app }) => !LOGOS[app])).toEqual([]);
  });

  it("puts a given app on top of the bot's stack and keeps every app once", () => {
    const next = give(give(START, "Slack", 0), "Gmail", 1);
    expect(next.filter((item) => item.home === 0).map((item) => item.app)).toEqual(["Slack"]);
    expect(next.filter((item) => item.home === 1).map((item) => item.app)).toEqual(["GitHub", "Gmail"]);
    expect(next.map((item) => item.app).sort()).toEqual(START.map((item) => item.app).sort());
  });

  it("leaves the order alone when an app is dropped where it already is", () => {
    expect(give(START, "Slack", FREE)).toBe(START);
  });

  it("keeps every free app in place when another one is taken", () => {
    expect(spotOf(give(START, "Slack", 0), "Notion")).toEqual(spotOf(START, "Notion"));
  });

  it("gives every app its own spot, even when one bot has them all", () => {
    for (const home of [FREE, 0, 1, 2] as const) {
      const placed = START.reduce((board, { app }) => give(board, app, home), START);
      expect(new Set(placed.map(({ app }) => JSON.stringify(spotOf(placed, app)))).size).toBe(START.length);
    }
  });

  it("never loses an app during the demo", () => {
    for (const beat of DEMO) expect(beat.placed).toHaveLength(START.length);
  });
});
