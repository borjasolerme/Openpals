import { describe, expect, it } from "vitest";

import { firstLink, textParts } from "./text-links";

describe("text links", () => {
  it("finds web addresses in plain text without the punctuation after them", () => {
    expect(textParts("deck: https://drive.google.com/file/d/1. Thanks")).toEqual([
      { text: "deck: " }, { text: "https://drive.google.com/file/d/1", href: "https://drive.google.com/file/d/1" }, { text: ". Thanks" },
    ]);
    expect(textParts("no links")).toEqual([{ text: "no links" }]);
  });

  it("names the first web address in a cell", () => {
    expect(firstLink("see https://a.test/x and https://b.test")).toBe("https://a.test/x");
    expect(firstLink("javascript:alert(1)")).toBeUndefined();
  });
});
