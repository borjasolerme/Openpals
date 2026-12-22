import { describe, expect, it } from "vitest";
import { soleLinkPreview } from "./link-previews";

describe("soleLinkPreview", () => {
  it("takes a message that is one link, bare, named or in angle brackets", () => {
    expect(soleLinkPreview(" https://example.com/blog/how-we-ship\n")).toEqual({ url: "https://example.com/blog/how-we-ship", github: null });
    expect(soleLinkPreview("[The launch notes](https://example.org/notes)")).toEqual({ url: "https://example.org/notes", label: "The launch notes", github: null });
    expect(soleLinkPreview("<https://example.com/three>")).toEqual({ url: "https://example.com/three", github: null });
  });

  it("leaves a link to the text when the message says anything else", () => {
    expect(soleLinkPreview("Read https://example.com/a first.")).toBeNull();
    expect(soleLinkPreview("Here it is:\nhttps://example.com/a")).toBeNull();
    expect(soleLinkPreview("[Notes](https://example.com/notes) are ready")).toBeNull();
    expect(soleLinkPreview("- [Notes](https://example.com/notes)")).toBeNull();
  });

  it("leaves several links to the text", () => {
    expect(soleLinkPreview("https://example.com/1\n\nhttps://example.com/2")).toBeNull();
    expect(soleLinkPreview("[One](https://example.com/1) [Two](https://example.com/2)")).toBeNull();
  });

  it("drops the full stop after a bare address and keeps no label that only repeats the address", () => {
    expect(soleLinkPreview("https://example.com/page.")).toEqual({ url: "https://example.com/page", github: null });
    expect(soleLinkPreview("[example.com/x](https://example.com/x)")).toEqual({ url: "https://example.com/x", github: null });
  });

  it("keeps an address with marks that Markdown would read as emphasis", () => {
    expect(soleLinkPreview("https://example.com/*a*/_b_")?.url).toBe("https://example.com/*a*/_b_");
  });

  it("recognises a GitHub pull request by its shape", () => {
    expect(soleLinkPreview("https://github.com/acme/app/pull/42")?.github).toMatchObject({ kind: "pull", owner: "acme", repo: "app", number: 42 });
  });

  it("ignores code, pictures, local files, other schemes and addresses that hide the host", () => {
    expect(soleLinkPreview("`https://example.com/in-code`")).toBeNull();
    expect(soleLinkPreview("[![Chart](https://example.com/chart.png)](https://example.com/report)")).toBeNull();
    expect(soleLinkPreview("[report](/Users/me/report.pdf)")).toBeNull();
    expect(soleLinkPreview("[mail](mailto:me@example.com)")).toBeNull();
    expect(soleLinkPreview("https://example.com@evil.test/login")).toBeNull();
  });
});
