// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Routine, RoutineRun } from "@/lib/routines";
import type { Bot } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), api: vi.fn(), runs: [] as unknown[] }));
vi.mock("@/state/store", async (original) => {
  const store = await original<typeof import("@/state/store")>();
  return { ...store, api: fixture.api, useStore: () => ({ state: { ...store.initialState, routineRuns: fixture.runs }, dispatch: fixture.dispatch }) };
});
vi.mock("../RoutinesPage", () => ({ RoutineEditor: ({ routine }: { routine: Routine }) => createElement("div", { "data-editor": routine.id }) }));

const { RoutinePage } = await import("./RoutinePage");

const bot = { id: "scout", name: "Scout", color: "green", messages: [] } as unknown as Bot;
const routine = (extra: Partial<Routine> = {}) => ({
  id: "r1", name: "Morning mail", botId: "scout", prompt: "Read the mail.", enabled: true, nextRunAt: Date.now() + 3_600_000,
  schedule: { type: "daily", time: "09:00", weekdays: [1] }, ...extra,
}) as unknown as Routine;
const failed = { id: "run-1", routineId: "r1", botId: "scout", status: "failed", error: "No connection", scheduledFor: 1, finishedAt: 2 } as unknown as RoutineRun;

let host: HTMLDivElement, root: Root;
const draw = (shown = routine()) => act(async () => root.render(createElement(RoutinePage, { bot, routine: shown })));
const button = (name: string) => [...host.querySelectorAll("button")].find((candidate) => (candidate.getAttribute("aria-label") ?? candidate.textContent) === name)!;
const press = (name: string) => act(async () => button(name).click());

beforeEach(() => {
  vi.clearAllMocks();
  fixture.runs = [];
  fixture.api.mockImplementation(async (_path: string, init?: RequestInit) => ({ routine: { ...routine(), ...JSON.parse(String(init?.body ?? "{}")) } }));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("runs it now, pauses it, and opens its editor", async () => {
  await draw();
  await press("Pause");
  expect(fixture.api).toHaveBeenCalledWith("/api/routines/r1", { method: "PATCH", body: JSON.stringify({ enabled: false }) });
  await press("Run now");
  expect(fixture.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ type: "runRoutine", routineId: "r1" }));
  await press("Edit");
  expect(host.querySelector("[data-editor=r1]")).not.toBeNull();
});

it("deletes only after the person agrees", async () => {
  const ask = vi.fn(() => false);
  vi.stubGlobal("confirm", ask);
  await draw();
  await press("Delete");
  expect(fixture.dispatch).not.toHaveBeenCalled();
  ask.mockReturnValue(true);
  await press("Delete");
  expect(ask).toHaveBeenLastCalledWith(expect.stringContaining("Morning mail"));
  expect(fixture.dispatch).toHaveBeenLastCalledWith({ type: "deleteRoutine", routineId: "r1" });
});

it("shows what went wrong last, and folds long instructions until asked", async () => {
  fixture.runs = [failed, { ...failed, id: "run-2" }];
  await draw(routine({ prompt: "Read every mail. ".repeat(40) }));
  expect(host.querySelector("[data-automation-status]")!.getAttribute("data-automation-status")).toBe("needs-you");
  expect(host.textContent).toContain("No connection");
  const text = () => host.querySelector("p[dir=auto]")!.className;
  expect(text()).toContain("line-clamp-5");
  await press("Show more");
  expect(text()).not.toContain("line-clamp-5");
});
