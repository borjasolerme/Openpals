// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollEdges } from "@/hooks/use-scroll-edges";
import { ScrollRow } from "./ScrollRow";

afterEach(() => vi.unstubAllGlobals());

describe("a row that scrolls sideways", () => {
  it("knows which sides hide something, right to left too", () => {
    const box = { scrollWidth: 500, clientWidth: 300 };
    expect(scrollEdges({ ...box, scrollLeft: 0 })).toEqual({ left: false, right: true });
    expect(scrollEdges({ ...box, scrollLeft: 100 })).toEqual({ left: true, right: true });
    expect(scrollEdges({ ...box, scrollLeft: 200 })).toEqual({ left: true, right: false });
    expect(scrollEdges({ ...box, scrollLeft: 0 }, true)).toEqual({ left: true, right: false });
    expect(scrollEdges({ scrollWidth: 300, clientWidth: 300, scrollLeft: 0 })).toEqual({ left: false, right: false });
  });

  it("fades and offers an arrow only at a side that hides more, and an arrow moves one step", () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    let resized = () => {};
    vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { resized = callback; } observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(createElement(ScrollRow, { role: "list", step: 212 }, "tiles")));
    const row = host.querySelector<HTMLElement>('[role="list"]')!;
    const arrow = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    expect(row.className).not.toContain("mask-image");
    Object.defineProperty(row, "scrollWidth", { value: 900 });
    Object.defineProperty(row, "clientWidth", { value: 300 });
    const scrollBy = vi.spyOn(row, "scrollBy").mockImplementation(() => {});
    act(() => resized());
    expect(row.className).toContain("mask-image");
    expect(arrow("Scroll left")).toBeNull();
    act(() => arrow("Scroll right")!.click());
    expect(scrollBy).toHaveBeenCalledWith({ left: 212, behavior: "smooth" });
    act(() => { row.scrollLeft = 600; row.dispatchEvent(new Event("scroll")); });
    expect(arrow("Scroll left")).not.toBeNull();
    expect(arrow("Scroll right")).toBeNull();
    act(() => root.unmount());
    host.remove();
  });
});
