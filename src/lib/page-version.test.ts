// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdPage } from "./page-hold";
import { entryScript, watchPageVersion, type PageWatch } from "./page-version";

const page = (build: string) => `<head><link rel="stylesheet" href="/assets/index-a.css"><script type="module" crossorigin src="/assets/index-${build}.js"></script></head>`;

describe("an open window after the server is updated", () => {
  let served: string;
  let watch: PageWatch;
  const reload = vi.fn();
  const visibility = (value: DocumentVisibilityState) => vi.spyOn(document, "visibilityState", "get").mockReturnValue(value);
  const open = () => { watch = watchPageVersion(reload, "/assets/index-old.js"); };

  beforeEach(() => {
    vi.useFakeTimers();
    reload.mockClear();
    sessionStorage.clear();
    served = page("new");
    document.body.innerHTML = "";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(served)));
    visibility("hidden");
  });
  afterEach(() => {
    watch.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads the build from the page's main script", () => {
    open();
    expect(entryScript(page("BzQ_1-x"))).toBe("/assets/index-BzQ_1-x.js");
    expect(entryScript("<p>502</p>")).toBeNull();
  });

  it("loads the new version once nobody is looking, and only once for the same version", async () => {
    open();
    await watch.check();
    vi.advanceTimersByTime(5_000);
    expect(reload).toHaveBeenCalledTimes(1);
    open();
    await watch.check();
    vi.advanceTimersByTime(60_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves the page alone when the version is the same or the server gives no page", async () => {
    open();
    served = page("old");
    await watch.check();
    served = "<p>502</p>";
    await watch.check();
    vi.advanceTimersByTime(300_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it("waits, in a window someone is using, for a minute without a touch", async () => {
    visibility("visible");
    open();
    await watch.check();
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(30_000);
      window.dispatchEvent(new Event("pointermove"));
    }
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(65_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never interrupts a call, an open dialog or a field being filled in, but a kept draft does not hold it", async () => {
    open();
    await watch.check();
    const release = holdPage();
    vi.advanceTimersByTime(60_000);
    release();
    document.body.innerHTML = `<div role="dialog"></div>`;
    vi.advanceTimersByTime(60_000);
    document.body.innerHTML = `<input>`;
    document.querySelector("input")!.focus();
    vi.advanceTimersByTime(60_000);
    expect(reload).not.toHaveBeenCalled();
    document.body.innerHTML = `<textarea data-composer-input></textarea>`;
    document.querySelector("textarea")!.focus();
    vi.advanceTimersByTime(5_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
