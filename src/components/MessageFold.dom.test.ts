// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { MessageFold } from "./MessageFold";

let host: HTMLDivElement;
let root: Root;
const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get");
const draw = (reveal?: number) => act(async () => root.render(createElement(MessageFold, { reveal, children: "words" })));
const folded = () => host.querySelector("[data-folded]") !== null;
const button = () => host.querySelector("button");

beforeEach(() => {
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("a long message of the person's own", () => {
  it("is shown whole up to 712px", async () => {
    height.mockReturnValue(712);
    await draw();
    expect(folded()).toBe(false);
    expect(button()).toBeNull();
  });

  it("folds past that, and opens and closes from its button", async () => {
    height.mockReturnValue(713);
    await draw();
    expect(folded()).toBe(true);
    expect(button()!.textContent).toBe("Show more");
    await act(async () => button()!.click());
    expect(folded()).toBe(false);
    expect(button()!.textContent).toBe("Show less");
  });

  it("opens by itself when a search finds a word inside", async () => {
    height.mockReturnValue(900);
    await draw();
    await draw(7);
    expect(folded()).toBe(false);
  });
});
