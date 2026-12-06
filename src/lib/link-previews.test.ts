import { describe, expect, it } from "vitest";
import { collectLinkPreviews } from "./link-previews";

const urls = (text: string) => collectLinkPreviews(text).map((link) => link.url);

describe("collectLinkPreviews", () => {
  it("takes a link that is alone on its line, bare or named", () => {
    expect(collectLinkPreviews("Here it is:\nhttps://example.com/blog/how-we-ship\n\n[The launch notes](https://example.org/notes)")).toEqual([
      { url: "https://example.com/blog/how-we-ship", github: null },
      { url: "https://example.org/notes", label: "The launch notes", github: null },
    ]);
  });

  it("leaves a link inside a sentence to the text", () => {
    expect(urls("Read https://example.com/a first.")).toEqual([]);
    expect(urls("See [the notes](https://example.com/notes) for more.")).toEqual([]);
  });

  it("takes a link that is a list item or follows a hard break", () => {
    expect(urls("- https://example.com/one\n- [Two](https://example.com/two)\n\nSources  \n<https://example.com/three>")).toEqual([
      "https://example.com/one",
      "https://example.com/two",
      "https://example.com/three",
    ]);
  });

  it("drops the full stop after a bare address and keeps no label that only repeats the address", () => {
    expect(collectLinkPreviews("https://example.com/page.\n\n[example.com/x](https://example.com/x)")).toEqual([
      { url: "https://example.com/page", github: null },
      { url: "https://example.com/x", github: null },
    ]);
  });

  it("shows each address once and stops at the limit", () => {
    const text = ["https://example.com/1", "https://example.com/1", "https://example.com/2", "https://example.com/3", "https://example.com/4"].join("\n\n");
    expect(urls(text)).toEqual(["https://example.com/1", "https://example.com/2", "https://example.com/3"]);
  });

  it("recognises a GitHub pull request by its shape", () => {
    expect(collectLinkPreviews("https://github.com/acme/app/pull/42")[0]?.github).toMatchObject({ kind: "pull", owner: "acme", repo: "app", number: 42 });
  });

  it("ignores code, pictures, local files, other schemes and addresses that hide the host", () => {
    expect(urls("```\nhttps://example.com/in-code\n```")).toEqual([]);
    expect(urls("[![Chart](https://example.com/chart.png)](https://example.com/report)")).toEqual([]);
    expect(urls("[report](/Users/me/report.pdf)\n\n[mail](mailto:me@example.com)\n\nftp://example.com/file")).toEqual([]);
    expect(urls("https://example.com@evil.test/login")).toEqual([]);
  });
});
