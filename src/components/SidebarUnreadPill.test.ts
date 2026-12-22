// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SidebarUnreadPills } from "./SidebarUnreadPill";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
let see: (rows: Record<string, number>) => Promise<void>;
const scrolled = vi.fn();
const row = (id: string) => host.querySelector<HTMLElement>(`[data-sidebar-item="${id}"]`)!;
const pill = (edge: "top" | "bottom") => host.querySelector<HTMLButtonElement>(`[data-sidebar-unread-pill="${edge}"]`);
const mount = (arrowOnly = false) => act(async () => root.render(createElement(SidebarUnreadPills, { rootRef: { current: host }, unread: "a b c", arrowOnly })));

beforeEach(() => {
  host = document.createElement("div");
  host.innerHTML = '<div data-sidebar-scroll>' + ["a", "b", "c", "read"].map((id) => `<div data-sidebar-item="${id}" ${id === "read" ? "" : "data-unread"}></div>`).join("") + "</div><div id='pills'></div>";
  document.body.append(host);
  for (const id of ["a", "b", "c"]) row(id).scrollIntoView = () => scrolled(id);
  root = createRoot(host.querySelector("#pills")!);
  vi.stubGlobal("IntersectionObserver", class {
    watched: Element[] = [];
    constructor(report: (entries: object[]) => void) {
      see = (rows) => act(async () => report(this.watched.map((target) => {
        const top = rows[(target as HTMLElement).dataset.sidebarItem!]!;
        return { target, isIntersecting: top >= 0 && top <= 500, boundingClientRect: { top }, rootBounds: { top: 0 } };
      })));
    }
    observe(target: Element) { this.watched.push(target); }
    disconnect() {}
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  scrolled.mockReset();
  vi.unstubAllGlobals();
});

it("names how many unread rows are past each edge, and goes to the nearest", async () => {
  await mount();
  await see({ a: 20, b: 200, c: 480 });
  expect(pill("top") ?? pill("bottom")).toBeNull();
  await see({ a: -300, b: -60, c: 900 });
  expect(pill("top")!.textContent).toBe("More unread");
  expect(pill("top")!.title).toBe("2 more unread");
  expect(pill("bottom")!.getAttribute("aria-label")).toBe("1 more unread");
  await act(async () => pill("top")!.click());
  await act(async () => pill("bottom")!.click());
  expect(scrolled.mock.calls).toEqual([["b"], ["c"]]);
});

it("is an arrow alone in the rail, with the same name", async () => {
  await mount(true);
  await see({ a: 20, b: 900, c: 950 });
  expect(pill("bottom")!.textContent).toBe("");
  expect(pill("bottom")!.getAttribute("aria-label")).toBe("2 more unread");
});
