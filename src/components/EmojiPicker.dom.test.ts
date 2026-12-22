// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { emojiPreferences, forgetEmojiPreferences, MAX_PINNED_EMOJI, togglePinnedEmoji } from "@/lib/emoji-preferences";
import { setLocale } from "@/lib/i18n";
import EmojiPicker from "./EmojiPicker";

it("says why a pin past the limit is refused, and drops none of the others", async () => {
  setLocale("en");
  localStorage.clear();
  forgetEmojiPreferences();
  const six = ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊"];
  six.forEach(togglePinnedEmoji);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(EmojiPicker, { onPick: vi.fn() })));
  const cell = (emoji: string) => [...host.querySelectorAll<HTMLButtonElement>(".grid button")].find((button) => button.textContent === emoji)!;
  const pin = (emoji: string) => act(async () => { cell(emoji).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
  await pin("🐻");
  expect(host.querySelector("[role=alert]")?.textContent).toBe(`You can pin up to ${MAX_PINNED_EMOJI}. Unpin one first.`);
  expect(emojiPreferences().pinned).toEqual(six);
  await pin("🐶");
  expect(host.querySelector("[role=alert]")).toBeNull();
  await act(async () => root.unmount());
  host.remove();
});
