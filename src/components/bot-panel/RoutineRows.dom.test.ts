// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Routine } from "@/lib/routines";
import { RoutineRows } from "./RoutineRows";

const routine = (name: string, enabled: boolean, nextRunAt?: number) => ({
  id: name, name, enabled, nextRunAt, botId: "b", schedule: { type: "weekly", time: "09:00", weekdays: [1] },
}) as unknown as Routine;
const routines = [routine("off", false), routine("late", true, 30), routine("soon", true, 10), routine("mid", true, 20)];

let host: HTMLDivElement, root: Root;
const onOpenAll = vi.fn(), onOpen = vi.fn(), onToggle = vi.fn();
const rows = () => [...host.querySelectorAll("[data-panel-row=routine]")];
beforeEach(async () => {
  setLocale("en");
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(createElement(RoutineRows, { routines, color: "green", onOpenAll, onOpen, onToggle })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("shows the first three, soonest first, and the rest when asked", async () => {
  expect(rows().map((row) => row.textContent)).toEqual([expect.stringContaining("soon"), expect.stringContaining("mid"), expect.stringContaining("late")]);
  await act(async () => host.querySelector<HTMLButtonElement>("[data-panel-action=more-routines]")!.click());
  expect(rows()).toHaveLength(4);
  expect(rows()[3]!.textContent).toContain("Paused");
  expect(host.querySelector("[data-panel-action=more-routines]")).toBeNull();
});

it("says so while the last run of an active routine failed", async () => {
  const failing = [{ ...routines[2]!, failureStreak: 2 }, { ...routines[0]!, failureStreak: 1 }];
  await act(async () => root.render(createElement(RoutineRows, { routines: failing, color: "green", onOpenAll, onOpen, onToggle })));
  expect(rows()[0]!.textContent).toMatch(/Last run failed · /);
  expect(rows()[1]!.textContent).not.toContain("Last run failed");
});

it("turns a routine on or off without opening it", async () => {
  await act(async () => rows()[0]!.querySelector<HTMLButtonElement>("[role=switch]")!.click());
  expect(onToggle).toHaveBeenCalledExactlyOnceWith(routines[2]);
  expect(onOpen).not.toHaveBeenCalled();
});

it("opens the routine clicked, and every run from the heading", async () => {
  await act(async () => rows()[1]!.querySelector<HTMLButtonElement>("button")!.click());
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(routines[3]);
  await act(async () => host.querySelector<HTMLButtonElement>("[data-panel-page=routines]")!.click());
  expect(onOpenAll).toHaveBeenCalledOnce();
});
