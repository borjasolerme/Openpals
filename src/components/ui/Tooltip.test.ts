// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TIP_LEAVE_MS, TIP_OPEN_MS } from "@/lib/title-tips";
import { TooltipLayer } from "./Tooltip";

let root: Root;
let host: HTMLElement;
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ogb", { platform: "win32" });
  vi.useFakeTimers();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  host = document.body.appendChild(document.createElement("div"));
  await act(async () => root.render(createElement(TooltipLayer)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const over = (target: Element, pointerType = "mouse") =>
  act(async () => { target.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType })); });
const tip = () => document.querySelector<HTMLElement>('[role="tooltip"]');
function add(html: string): HTMLElement {
  host.insertAdjacentHTML("beforeend", html);
  return host.lastElementChild as HTMLElement;
}

describe("the tooltip layer", () => {
  it("draws a title after the wait, takes the system's away, and puts it back on leaving", async () => {
    const button = add('<button aria-label="Send" title="Send the message"><svg></svg></button>');
    await over(button);
    expect(button.getAttribute("title")).toBe("");
    expect(button.getAttribute("aria-description")).toBe("Send the message");
    await pass(TIP_OPEN_MS - 1);
    expect(tip()).toBeNull();
    await pass(1);
    expect(tip()?.textContent).toBe("Send the message");
    await over(document.body);
    await pass(TIP_LEAVE_MS);
    expect(tip()).toBeNull();
    expect(button.outerHTML).toBe('<button aria-label="Send" title="Send the message"><svg></svg></button>');
  });

  it("keeps the name of a control only its title names", async () => {
    const button = add('<button title="Close"><svg></svg></button>');
    await over(button);
    expect(button.getAttribute("aria-label")).toBe("Close");
    await over(document.body);
    expect(button.hasAttribute("aria-label")).toBe(false);
  });

  it("opens at once beside one just shown", async () => {
    const [first, second] = [add('<button title="One"></button>'), add('<button title="Two"></button>')];
    await over(first);
    await pass(TIP_OPEN_MS);
    await over(second);
    await pass(0);
    expect(tip()?.textContent).toBe("Two");
  });

  it("stays quiet when the title only repeats the label, unless it has keys to show", async () => {
    await over(add('<button title="Settings">Settings</button>'));
    await pass(TIP_OPEN_MS);
    expect(tip()).toBeNull();
    await over(add('<button title="New bot" data-shortcut="new-bot">New bot</button>'));
    await pass(TIP_OPEN_MS);
    expect(tip()?.textContent).toBe("New botCtrl N");
  });

  it("ignores a finger, and goes at a key or a press", async () => {
    const button = add('<button title="One"></button>');
    await over(button, "touch");
    await pass(TIP_OPEN_MS);
    expect(tip()).toBeNull();
    await over(button);
    await pass(TIP_OPEN_MS);
    expect(tip()).not.toBeNull();
    await act(async () => { button.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })); });
    await pass(TIP_LEAVE_MS);
    expect(tip()).toBeNull();
  });

  it("follows a title that changes while it shows", async () => {
    const button = add('<button aria-label="Copy" title="Copy"></button>');
    await over(button);
    await pass(TIP_OPEN_MS);
    await act(async () => { button.setAttribute("title", "Copied"); });
    await pass(0);
    expect(tip()?.textContent).toBe("Copied");
    await over(document.body);
    expect(button.getAttribute("title")).toBe("Copied");
  });
});
