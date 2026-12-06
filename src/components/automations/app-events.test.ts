// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Bot } from "@/state/store-types";

const fixture = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  dispatch: vi.fn(),
  api: vi.fn(async (..._args: unknown[]) => ({}) as unknown),
}));
vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  useStore: () => ({ state: fixture.state, dispatch: fixture.dispatch }),
  api: (...args: unknown[]) => fixture.api(...args),
}));
vi.mock("@/lib/connected-apps", () => ({
  preloadConnectedApps: async () => ({
    authoritative: true,
    services: {
      github: { connected: true, accounts: [{ id: "ca_work", alias: "work", status: "ACTIVE" }, { id: "ca_home", status: "ACTIVE" }] },
      notion: { connected: false, accounts: [{ id: "ca_n", status: "EXPIRED" }] },
    },
  }),
}));
vi.mock("../bot-settings/useBotApps", () => ({ loadAppCards: async () => new Map([["github", { label: "GitHub" }]]) }));

const { AppEventEditor } = await import("./AppEventEditor");
const { NewAutomation } = await import("./NewAutomation");
const { TriggersPage } = await import("../TriggersPage");
const { automationSentence, automationsFrom, automationStatus } = await import("@/lib/automations");
const { projectedRoutineItems } = await import("@/lib/routine-calendar");

const now = Date.now();
const bot = { id: "bot-a", name: "Scout", threadId: "thread-a", hidden: false, messages: [] } as unknown as Bot;
const TRIGGERS = [
  { slug: "GITHUB_PULL_REQUEST_EVENT", toolkit: "github", name: "Pull request event", description: "Opened, closed or synchronized.", fields: [
    { key: "owner", title: "Owner", type: "string", required: true },
    { key: "repo", title: "Repo", type: "string", required: true },
    { key: "draft", title: "Draft", type: "boolean", required: false },
  ] },
  { slug: "GITHUB_STAR_ADDED_EVENT", toolkit: "github", name: "Star added", fields: [] },
];
const eventRoutine = {
  id: "r-event", name: "", prompt: "Summarize the pull request", target: "bot", botId: "bot-a", runOn: "maus", enabled: true,
  schedule: { type: "app_event", toolkit: "github", trigger: "GITHUB_PULL_REQUEST_EVENT", eventName: "Pull request event", config: { owner: "acme", repo: "web" } },
  durationMinutes: 30, nextRunAt: null, createdAt: now, updatedAt: now,
};

let root: Root | null = null;
function mount(element: ReturnType<typeof createElement>) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  flushSync(() => root!.render(element));
  return document.body;
}
const button = (container: HTMLElement, label: string) => {
  const found = [...container.querySelectorAll("button")].find((candidate) => candidate.textContent?.trim() === label);
  if (!found) throw new Error(`no ${label} button in ${container.innerHTML}`);
  return found;
};
function choose(element: HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
  flushSync(() => element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })));
}
const field = <T extends Element>(container: HTMLElement, label: string) => {
  const found = container.querySelector<T>(`[aria-label="${label}"]`);
  if (!found) throw new Error(`no ${label} in ${container.innerHTML}`);
  return found;
};

beforeEach(() => {
  fixture.dispatch.mockReset();
  fixture.api.mockReset();
  fixture.api.mockImplementation(async (path: unknown) => {
    if (String(path).startsWith("/api/app-events/triggers")) return { triggers: TRIGGERS };
    if (path === "/api/routines") return { routine: { ...eventRoutine, id: "r-new" } };
    return {};
  });
  fixture.state = { hydrated: true, bots: [bot], selectedId: "", routines: [], webhooks: [], routineRuns: [], webhookAttempts: [], routinesLoadState: "ready" };
});
afterEach(() => { root?.unmount(); root = null; document.body.innerHTML = ""; });

describe("When something happens in an app", () => {
  it("is the third way to set one up yourself", () => {
    const onSetUpYourself = vi.fn();
    const container = mount(createElement(NewAutomation, { onClose: vi.fn(), onSetUpYourself }));
    flushSync(() => button(container, "Set it up yourself").click());
    flushSync(() => button(container, "When something happens in a connected app").click());
    flushSync(() => button(container, "Continue").click());
    expect(onSetUpYourself).toHaveBeenCalledWith("event", "bot-a");
  });

  it("picks a connected app, one of its events, the event's filters, then the bot and what it does", async () => {
    const onClose = vi.fn();
    const container = mount(createElement(AppEventEditor, { bots: [bot], onClose }));
    await vi.waitFor(() => expect(container.querySelector('select[aria-label="App"]')).not.toBeNull());
    const apps = [...field<HTMLSelectElement>(container, "App").options].map((option) => option.textContent);
    expect(apps).toEqual(["Choose an app", "GitHub"]);
    choose(field<HTMLSelectElement>(container, "App"), "github");
    await vi.waitFor(() => expect(container.querySelector('select[aria-label="What happens"]')).not.toBeNull());
    expect(fixture.api).toHaveBeenCalledWith("/api/app-events/triggers?toolkit=github");
    choose(field<HTMLSelectElement>(container, "What happens"), "GITHUB_PULL_REQUEST_EVENT");
    expect(container.textContent).toContain("Opened, closed or synchronized.");
    expect(container.querySelector("[data-app-event-filters]")!.textContent).toContain("Owner *");
    choose(field<HTMLSelectElement>(container, "Account"), "ca_work");
    choose(field<HTMLInputElement>(container, "Owner"), "acme");
    choose(field<HTMLTextAreaElement>(container, "What should it do?"), "Summarize the pull request");
    flushSync(() => button(container, "Save").click());
    expect(container.querySelector('[role="alert"]')!.textContent).toBe("Fill in Repo");
    expect(fixture.api).not.toHaveBeenCalledWith("/api/routines", expect.anything());

    choose(field<HTMLInputElement>(container, "Repo"), "web");
    choose(field<HTMLSelectElement>(container, "Draft (optional)"), "false");
    choose(field<HTMLInputElement>(container, "It mentions (optional)"), "urgent");
    flushSync(() => button(container, "Save").click());
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    const [, request] = fixture.api.mock.calls.find(([path]) => path === "/api/routines")! as [string, { method: string; body: string }];
    expect(request.method).toBe("POST");
    expect(JSON.parse(request.body)).toEqual({
      name: "GitHub: Pull request event", prompt: "Summarize the pull request", botId: "bot-a", enabled: true, runOn: "maus",
      schedule: { type: "app_event", toolkit: "github", trigger: "GITHUB_PULL_REQUEST_EVENT", eventName: "Pull request event", config: { owner: "acme", repo: "web", draft: false }, match: "urgent", accountId: "ca_work" },
    });
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "routinePatched", routine: expect.objectContaining({ id: "r-new" }) });
  });

  it("edits a saved one in place", async () => {
    const container = mount(createElement(AppEventEditor, { routine: eventRoutine as never, bots: [bot], onClose: vi.fn() }));
    await vi.waitFor(() => expect(container.querySelector('input[aria-label="Owner"]')).not.toBeNull());
    expect(field<HTMLInputElement>(container, "Owner").value).toBe("acme");
    choose(field<HTMLInputElement>(container, "Repo"), "api");
    flushSync(() => button(container, "Save").click());
    await vi.waitFor(() => expect(fixture.api).toHaveBeenCalledWith("/api/routines/r-event", expect.objectContaining({ method: "PATCH" })));
  });

  it("is a bottom sheet on a phone that Cancel and Escape close", () => {
    const onClose = vi.fn();
    const container = mount(createElement(AppEventEditor, { bots: [bot], onClose }));
    const editor = container.querySelector("[data-app-event-editor]")!;
    expect(editor.classList.contains("sheet")).toBe(true);
    expect(editor.closest(".sheet-frame")).not.toBeNull();
    flushSync(() => button(container, "Cancel").click());
    flushSync(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("is listed with its icon, app and event, and kept off the calendar grid", () => {
    fixture.state.routines = [eventRoutine];
    const container = mount(createElement(TriggersPage, { onBack: vi.fn(), onOpenRoom: vi.fn() }));
    const row = container.querySelector('[data-automation="r-event"]')!;
    expect(row.querySelector("[data-automation-event]")).not.toBeNull();
    expect(row.textContent).toContain("When “Pull request event” happens in GitHub, Scout summarizes the pull request");
    const [automation] = automationsFrom({ routines: [eventRoutine] as never, webhooks: [], runs: [] });
    expect(automation!.kind).toBe("event");
    expect(automationSentence(automation!, "Scout")).toBe("When “Pull request event” happens in GitHub, Scout summarizes the pull request");
    expect(projectedRoutineItems([eventRoutine] as never, [], now - 86_400_000, now + 7 * 86_400_000)).toEqual([]);
  });

  it("needs the person while its trigger cannot be set up", () => {
    const [automation] = automationsFrom({ routines: [{ ...eventRoutine, eventTrouble: "Pull request event could not be set up in github: Missing repo" }] as never, webhooks: [], runs: [] });
    expect(automationStatus(automation!)).toEqual({ state: "needs-you", reason: "Pull request event could not be set up in github: Missing repo", fix: "edit" });
  });
});
