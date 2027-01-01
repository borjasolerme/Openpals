// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { createPullStore } from "@/lib/github-pulls";
import { ChatMarkdown } from "./ChatMarkdown";

vi.mock("@/state/api", async (original) => ({
  ...await original<typeof import("@/state/api")>(),
  api: vi.fn(async () => ({ pulls: { "acme/app/12": { state: "merged", title: "Faster start", additions: 9, deletions: 2 } } })),
}));

it("marks a pull request link with its state, bare or behind words, and no other link", async () => {
  setLocale("en");
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const text = "See https://github.com/acme/app/pull/12 or [PR #12](https://github.com/acme/app/pull/12), [the issue](https://github.com/acme/app/issues/12), [PR #13](https://github.com/acme/app/pull/13).";
  await act(async () => { root.render(createElement(ChatMarkdown, { text })); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 120)); });
  const links = [...host.querySelectorAll("a")];
  expect(links.map((link) => link.querySelector("[data-pull-state]")?.getAttribute("aria-label") ?? null)).toEqual(["Merged", "Merged", null, null]);
  await act(async () => root.unmount());
  host.remove();
});

it("asks again when the person comes back to the window, and listens only while links are shown", async () => {
  let at = 0;
  const ask = vi.fn(async () => ({}));
  const store = createPullStore(ask, () => at);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
  const leave = store.subscribe(() => {});
  store.show("a/b/1");
  await settle();
  at = 61_000;
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
  expect(ask).toHaveBeenCalledTimes(2);
  leave();
  at = 122_000;
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
  expect(ask).toHaveBeenCalledTimes(2);
});
