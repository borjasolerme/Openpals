// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { InboxItem } from "../../shared/inbox";
import { InboxList } from "./InboxList";

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const item = (over: Partial<InboxItem>): InboxItem => ({ id: "a", at: 1, reason: "message", needsYou: false, botId: "iris", botName: "Iris", threadId: "t", messageId: "m", text: "**Report** ready", ...over });

it("shows what waits for the person above what is new, and opens or finishes a row", async () => {
  const onOpen = vi.fn(), onDone = vi.fn();
  const ask = item({ id: "q", needsYou: true, reason: "waiting", text: undefined });
  await act(async () => root.render(createElement(InboxList, { items: [ask, item({})], bots: [], now: 60_000, onOpen, onDone })));
  expect([...host.querySelectorAll("h3")].map((heading) => heading.textContent)).toEqual(["Waiting for you", "New"]);
  expect(host.textContent).toContain("Waiting for your answer");
  expect(host.textContent).toContain("Report ready");
  const row = host.querySelector('[data-inbox-item="q"]')!;
  const [open, done] = row.querySelectorAll("button");
  await act(async () => open!.click());
  expect(onOpen).toHaveBeenCalledWith(ask);
  await act(async () => done!.click());
  expect(onDone).toHaveBeenCalledWith(ask);
});

it("draws no heading for a part with nothing in it", async () => {
  await act(async () => root.render(createElement(InboxList, { items: [item({})], bots: [], now: 1, onOpen: vi.fn(), onDone: vi.fn() })));
  expect(host.querySelectorAll("h3")).toHaveLength(1);
});
