import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Sidebar } from "@/components/Sidebar";
import { BotEditorStore, initialState, reducer } from "@/state/store";
import type { Action, AppState, Bot, Group } from "@/state/store-types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const testBot = (id: string, extra: Partial<Bot> = {}): Bot => ({
  id, threadId: `${id}-thread`, name: id, title: "", description: "", notifications: true,
  color: "green", unread: false, modelSelection: { instanceId: "fake", model: "m" }, messages: [], ...extra,
});
export const testRoom = (id: string, extra: Partial<Group> = {}): Group => ({
  id, threadId: `${id}-thread`, name: id, memberIds: [], messages: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 1, ...extra,
});

/** The whole sidebar on a page, over a store that reduces each action and remembers it; no server is behind it. */
export async function mountSidebar(over: Partial<AppState>, props: { collapseToIcons?: boolean } = {}) {
  let state: AppState = { ...initialState, connected: true, hydrated: true, activeView: "chat", selectedId: over.bots?.[0]?.id ?? "", ...over };
  const actions: Action[] = [];
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);
  const draw = () => {
    const value = { state, dispatch, flushBotPatches: async () => null, refreshInstances: async () => {}, refreshModels: async () => {} };
    root.render(createElement(BotEditorStore, { value, children: createElement(Sidebar, { open: true, onClose: () => {}, ...props }) }));
  };
  const dispatch = (action: Action) => {
    actions.push(action);
    state = reducer(state, action);
    draw();
  };
  const find = (selector: string) => document.querySelector<HTMLElement>(selector);
  const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  await act(async () => draw());
  return {
    actions,
    state: () => state,
    dispatch: (action: Action) => act(async () => dispatch(action)),
    find,
    all,
    settle,
    item: (id: string) => find(`[data-sidebar-item="${id}"]`)!,
    items: () => all("[data-sidebar-item]").map((element) => element.dataset.sidebarItem!),
    /** The control whose accessible name or text is `name`; the one on top when a dialog repeats it. */
    control: (name: string) => all("button, [role=menuitem], [role=menuitemcheckbox]").findLast((element) => (element.getAttribute("aria-label") ?? element.textContent) === name),
    click: (element: HTMLElement | null | undefined) => act(async () => element!.click()),
    fire: (target: EventTarget, event: Event) => act(async () => { target.dispatchEvent(event); }),
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

export type MountedSidebar = Awaited<ReturnType<typeof mountSidebar>>;
