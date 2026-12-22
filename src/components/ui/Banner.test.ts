// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LEAVE_MS } from "@/hooks/use-leave";
import { Banner } from "./Banner";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Banner", () => {
  it("interrupts a screen reader only for a problem", () => {
    expect(renderToStaticMarkup(createElement(Banner, { tone: "danger", title: "Offline" }))).toContain('role="alert"');
    expect(renderToStaticMarkup(createElement(Banner, { tone: "warning", title: "Almost full" }))).toContain('role="status"');
  });

  it("leaves before it tells its owner it is gone", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(createElement(Banner, { title: "New version", onDismiss })));
    await act(async () => host.querySelector("button")!.click());
    expect(onDismiss).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(LEAVE_MS); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });
});
