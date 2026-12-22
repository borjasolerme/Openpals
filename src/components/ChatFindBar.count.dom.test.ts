// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), api: vi.fn<() => Promise<{ hits: { messageId: string }[] }>>() }));
vi.mock("@/lib/open-message", () => ({ landOnSearchHit: vi.fn(async () => undefined) }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, api: fixture.api, useStore: () => ({ state: original.initialState, dispatch: fixture.dispatch }) };
});
const { ChatFindBar } = await import("./ChatFindBar");

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const type = (value: string) => act(async () => {
  const input = host.querySelector("input")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const answer = () => act(async () => { await vi.advanceTimersByTimeAsync(200); });
const count = () => host.querySelector('[role=status] > [aria-hidden]')?.textContent;

it("keeps the last count while the next search runs, and says 0/0 when nothing matches", async () => {
  fixture.api.mockResolvedValueOnce({ hits: [{ messageId: "a" }, { messageId: "b" }, { messageId: "c" }] });
  await act(async () => root.render(createElement(ChatFindBar, { threadId: "t1", transcriptRef: { current: null }, onClose: () => {} })));
  await type("la");
  expect(count()).toBeUndefined();
  await answer();
  expect(count()).toBe("1/3");
  fixture.api.mockResolvedValueOnce({ hits: [] });
  await type("lau");
  expect(count()).toBe("1/3");
  await answer();
  expect(count()).toBe("0/0");
  expect(host.querySelector("[role=status]")!.className).toContain("text-danger");
  await type("");
  expect(count()).toBeUndefined();
});
