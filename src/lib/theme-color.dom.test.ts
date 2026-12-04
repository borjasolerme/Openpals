// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { syncThemeColor, watchThemeColor } from "./theme-color";

const metas = () => [...document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];

afterEach(() => {
  document.head.innerHTML = "";
  document.body.removeAttribute("style");
  delete document.documentElement.dataset.skin;
});

describe("theme colour", () => {
  it("replaces the light and dark defaults with the page's own ground, in one tag", () => {
    document.head.innerHTML = '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#fcfcfc"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#121212">';
    document.body.style.backgroundColor = "rgb(18, 18, 18)";
    syncThemeColor();
    expect(metas().map((meta) => [meta.content, meta.getAttribute("media")])).toEqual([["rgb(18, 18, 18)", null]]);
  });

  it("follows a skin change on <html>", async () => {
    document.body.style.backgroundColor = "rgb(252, 252, 252)";
    const stop = watchThemeColor();
    expect(metas()[0]?.content).toBe("rgb(252, 252, 252)");
    document.body.style.backgroundColor = "rgb(18, 18, 18)";
    document.documentElement.dataset.skin = "midnight";
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(metas()[0]?.content).toBe("rgb(18, 18, 18)");
    stop();
  });

  it("leaves the tag alone while the page has no ground of its own yet", () => {
    document.head.innerHTML = '<meta name="theme-color" content="#121212">';
    syncThemeColor();
    expect(metas()[0]?.content).toBe("#121212");
  });
});
