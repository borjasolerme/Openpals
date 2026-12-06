// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { ConfigStatus } from "@/state/store";
import { keyEntry, setOutsideApp } from "./key-catalog";

const config = { openai: { configured: true, last4: "9z9z" }, mistral: { configured: true, last4: "1a1a" }, secretsOutside: ["OPENPALS_OPENAI_API_KEY"] } as unknown as ConfigStatus;

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, useStore: () => ({ state: { ...actual.initialState, config, instances: [] }, dispatch: vi.fn(), refreshInstances: vi.fn() }) };
});

const { KeyRow } = await import("./KeyRow");

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

it("shows a key the server reads from outside the app as set there, with nothing to change", () => {
  flushSync(() => root.render(createElement("div", null, createElement(KeyRow, { id: "openai" }), createElement(KeyRow, { id: "mistral" }))));
  const outside = host.querySelector("[data-key-row=openai]")!;
  expect(outside.getAttribute("data-key-state")).toBe("outside");
  expect(outside.textContent).toContain("Set outside the app");
  expect(outside.textContent).toContain("Change it there and restart the server.");
  expect(outside.querySelector("[data-key-replace], [data-key-remove], [data-key-input]")).toBeNull();
  expect(outside.querySelector("[data-key-masked]")?.textContent).toContain("9z9z");

  const own = host.querySelector("[data-key-row=mistral]")!;
  expect(own.getAttribute("data-key-state")).toBe("saved");
  expect(own.querySelector("[data-key-replace]")).not.toBeNull();
});

it("counts a row that uses another key as set outside when that key is", () => {
  expect(setOutsideApp(keyEntry("liveCalls"), config)).toBe(true);
  expect(setOutsideApp(keyEntry("elevenlabs"), config)).toBe(false);
  expect(setOutsideApp(keyEntry("openai"), null)).toBe(false);
});
