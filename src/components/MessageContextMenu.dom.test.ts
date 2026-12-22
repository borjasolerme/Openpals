// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Message } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ api: vi.fn(async () => ({})), dispatch: vi.fn() }));
vi.mock("@/state/store", async (original) => {
  const store = await original<typeof import("@/state/store")>();
  return { ...store, api: fixture.api, useStore: () => ({ state: store.initialState, dispatch: fixture.dispatch }) };
});
vi.mock("@/lib/reactor", () => ({ useReactor: () => "user" }));
const { setLocale } = await import("@/lib/i18n");
const { forgetEmojiPreferences } = await import("@/lib/emoji-preferences");
const { MessageActions } = await import("./MessageActions");
const { MESSAGE_ROW } = await import("./message-action");

const message: Message = { id: "m1", at: 1, role: "bot", kind: "text", text: "The build is green" };
const onReply = vi.fn();
let host: HTMLDivElement;
let root: Root;
const menu = () => document.querySelector<HTMLElement>("[data-message-context-menu]");
const labels = () => [...menu()!.querySelectorAll("[role=menuitem]")].map((item) => item.textContent);

async function rightClick(target: Element, pointerType = "mouse"): Promise<Event> {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 50 });
  await act(async () => {
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType }));
    target.dispatchEvent(event);
  });
  return event;
}

beforeEach(async () => {
  setLocale("en");
  localStorage.clear();
  forgetEmojiPreferences();
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(createElement("div", { [MESSAGE_ROW]: "" },
    createElement("p", null, "The build is green"),
    createElement("a", { href: "https://example.com" }, "log"),
    createElement(MessageActions, {
      side: "bot",
      basics: { threadId: "t1", message, text: message.text!, reactable: true, onReply },
      menu: [{ key: "copy", icon: null, label: "Copy", onSelect() {} }, { key: "pin", icon: null, label: "Pin message", onSelect() {} }],
    }))));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("right-clicking a message", () => {
  it("opens every action once at the pointer, with the reactions over them", async () => {
    expect((await rightClick(host.querySelector("p")!)).defaultPrevented).toBe(true);
    expect(labels()).toEqual(["Reply", "Copy", "Pin message"]);
    expect(menu()!.querySelectorAll("[role=toolbar] button")).toHaveLength(7);
    await act(async () => menu()!.querySelector<HTMLButtonElement>("[role=menuitem]")!.click());
    expect(onReply).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
  });

  it("reacts from the row and closes", async () => {
    await rightClick(host.querySelector("p")!);
    await act(async () => menu()!.querySelector<HTMLButtonElement>("[role=toolbar] button")!.click());
    expect(fixture.api).toHaveBeenCalledWith("/api/threads/t1/messages/m1/reactions", { method: "POST", body: JSON.stringify({ emoji: "👍", on: true }) });
    expect(menu()).toBeNull();
  });

  it("leaves links, and a long press, to the system", async () => {
    expect((await rightClick(host.querySelector("a")!)).defaultPrevented).toBe(false);
    expect((await rightClick(host.querySelector("p")!, "touch")).defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
  });

  it("turns into the emoji picker, where a search and Enter react with any emoji", async () => {
    await rightClick(host.querySelector("p")!);
    const { default: EmojiPicker } = await import("./EmojiPicker");
    expect(EmojiPicker).toBeTypeOf("function");
    await act(async () => { menu()!.querySelector<HTMLButtonElement>('[aria-label="More emoji"]')!.click(); });
    const field = await vi.waitFor(() => {
      const input = document.querySelector<HTMLInputElement>("[role=dialog] input");
      if (!input) throw new Error("the picker has not opened");
      return input;
    });
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "fox");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(fixture.api).toHaveBeenCalledWith("/api/threads/t1/messages/m1/reactions", { method: "POST", body: JSON.stringify({ emoji: "🦊", on: true }) });
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });
});
