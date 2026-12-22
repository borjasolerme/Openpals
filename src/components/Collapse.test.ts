// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { Collapse } from "./Collapse";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.useRealTimers(); });

it("keeps what it closes on the page while it moves, out of reach, then takes it off", async () => {
  vi.useFakeTimers();
  const host = document.createElement("div");
  const root = createRoot(host);
  const draw = (open: boolean) => act(async () => root.render(createElement(Collapse, { open, children: "rows" })));
  await draw(true);
  await draw(false);
  expect(host.textContent).toBe("rows");
  expect(host.firstElementChild!.hasAttribute("inert")).toBe(true);
  await act(async () => vi.advanceTimersByTime(250));
  expect(host.textContent).toBe("");
  await draw(true);
  expect(host.textContent).toBe("rows");
  await act(async () => root.unmount());
});
