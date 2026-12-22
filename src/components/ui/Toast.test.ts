// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentToasts, dismissToast, toast } from "@/lib/toast";
import { ToastHost } from "./Toast";

let root: Root;
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(ToastHost)));
});
afterEach(async () => {
  await act(async () => { for (const { id } of currentToasts()) dismissToast(id); root.unmount(); });
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-toast]")];
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("ToastHost", () => {
  it("shows a toast, then lets it leave by itself", async () => {
    await act(async () => { toast({ text: "Saved" }); });
    expect(cards()[0]).toMatchObject({ textContent: "Saved" });
    expect(cards()[0]!.getAttribute("role")).toBe("status");
    await pass(5_000);
    expect(cards()[0]!.classList.contains("animate-notice-out")).toBe(true);
    await pass(200);
    expect(cards()).toEqual([]);
  });

  it("waits while the pointer is on it", async () => {
    await act(async () => { toast({ text: "Saved" }); });
    await act(async () => { cards()[0]!.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })); });
    await pass(20_000);
    expect(cards()).toHaveLength(1);
    await act(async () => { cards()[0]!.dispatchEvent(new PointerEvent("pointerout", { bubbles: true })); });
    await pass(5_000);
    await pass(200);
    expect(cards()).toEqual([]);
  });

  it("runs its action once and leaves", async () => {
    const undo = vi.fn();
    await act(async () => { toast({ text: "Archived", action: { label: "Undo", onClick: undo } }); });
    await act(async () => { cards()[0]!.querySelector("button")!.click(); });
    await pass(200);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(cards()).toEqual([]);
  });
});
