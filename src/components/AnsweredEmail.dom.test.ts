// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { AnsweredEmail } from "./AnsweredEmail";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store", async (original) => ({ ...await original<typeof import("@/state/store")>(), api: fixture.api }));

let host: HTMLDivElement, root: Root;
const press = () => act(async () => host.querySelector("button")!.click());
beforeEach(async () => {
  setLocale("en");
  fixture.api.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(createElement(AnsweredEmail, { threadId: "th", messageId: "m1" })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("reads the email only when opened, once, and shows HTML as its words", async () => {
  expect(fixture.api).not.toHaveBeenCalled();
  fixture.api.mockResolvedValue({ email: { from: "Ada", at: 1_796_000_000_000, text: "<p>Can we <b>meet</b>?</p><script>x()</script>" } });
  await press();
  expect(fixture.api).toHaveBeenCalledExactlyOnceWith("/api/threads/th/messages/m1/draft/answers");
  expect(host.querySelector("[role=region]")!.textContent).toBe("Can we meet?");
  expect(host.textContent).toContain("Ada");
  await press();
  expect(host.querySelector("button")!.getAttribute("aria-expanded")).toBe("false");
  await press();
  expect(fixture.api).toHaveBeenCalledOnce();
});

it("says why it could not be read, and tries again the next time it is opened", async () => {
  fixture.api.mockRejectedValueOnce(new Error("Gmail did not answer."));
  await press();
  expect(host.textContent).toContain("Gmail did not answer.");
  await press();
  fixture.api.mockResolvedValue({ email: { from: "Ada", text: "" } });
  await press();
  expect(host.textContent).toContain("That email has no text.");
});
