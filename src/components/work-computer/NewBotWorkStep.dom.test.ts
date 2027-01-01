// @vitest-environment happy-dom
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";

const fx = vi.hoisted(() => ({
  step: { type: "newBot" as const },
  dispatch: vi.fn(),
  browser: false,
  profiles: [] as Array<{ id: string; name: string }>,
  computers: [] as Array<Record<string, unknown>>,
  calls: [] as Array<{ path: string; method: string; body?: unknown }>,
  pairing: { id: "pairing-1", code: "ABCD-EFGH-JKLM", url: "https://boat.example/pair#code=ABCD-EFGH-JKLM&lend=1", expiresAt: Date.now() + 10 * 60_000, hint: null },
  /** The open pairings the server lists: the guide's link until it is pasted there. */
  open: [] as Array<{ id: string }>,
}));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  const api = async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    fx.calls.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (path === "/api/work-computers") return { computers: fx.computers };
    if (path.startsWith("/api/work-computers/") && method === "PATCH") return { computer: null };
    if (path.startsWith("/api/work-computers/") && method === "DELETE") return { ok: true };
    if (path === "/api/auth/pairing" && method === "POST") { fx.open = [{ id: fx.pairing.id }]; return fx.pairing; }
    if (path === "/api/auth/pairing") return { pairings: fx.open };
    if (path === "/api/config" && method === "PATCH") return { browserProfiles: (JSON.parse(String(init!.body)) as { browserProfiles: unknown }).browserProfiles };
    if (path.endsWith("/test")) return { ok: true, image: { mimeType: "image/png", data: "c2NyZWVu" } };
    throw new Error(`unexpected ${method} ${path}`);
  };
  return {
    ...actual,
    api,
    useStore: () => ({
      state: { ...actual.initialState, config: { ...actual.initialState.config, features: { browser: fx.browser }, browserProfiles: fx.profiles }, newBotStep: fx.step, botCreationPending: false },
      dispatch: fx.dispatch,
    }),
  };
});

const { NewBotWorkStep } = await import("./NewBotWorkStep");

let host: HTMLDivElement;
let root: Root;
const mac = (extra: Record<string, unknown> = {}) => ({
  id: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", name: "Mac mini", platform: "darwin", online: true, busy: false, lent: true, paused: false,
  lastSeenAt: Date.now(), lastUsedAt: null, scopes: { folders: 0, terminal: false, screen: true }, ...extra,
});
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector(selector) as T | null;
const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes(text));
const click = async (element: HTMLElement | null | undefined) => { expect(element).toBeTruthy(); await act(async () => { element!.click(); }); await settle(); };
const created = () => fx.dispatch.mock.calls.map(([action]) => action).find((action) => action.type === "newBot");

beforeEach(async () => {
  setLocale("en");
  fx.dispatch.mockReset();
  fx.browser = false;
  fx.profiles = [];
  fx.computers = [];
  fx.calls = [];
  fx.open = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
const open = async () => { await act(async () => root.render(createElement(NewBotWorkStep))); await settle(); };

const choices = () => [...document.querySelectorAll("[data-work-place] [role=radio]")].map((row) => [row.getAttribute("data-panel-choice"), row.getAttribute("aria-checked")]);
const shared = () => document.querySelector<HTMLButtonElement>("[data-panel-row=shared-logins] [role=switch]");

it("asks where the bot works as one list, Your server first and chosen, with no Boat and no More options", async () => {
  await open();
  expect(q("[data-new-bot-work-step] h2")?.textContent).toBe("Where does this bot work?");
  expect(choices()).toEqual([["server", "true"]]);
  expect(document.body.textContent).toContain("Your server");
  expect(document.body.textContent).not.toContain("Boat");
  expect(button("More options")).toBeUndefined();
  await click(button("Create bot"));
  expect(created()).toEqual({ type: "newBot", work: { computer: "browser" } });
});

it("lists each lent computer by its own name with one thing beside it, and starts on one whose screen works", async () => {
  fx.computers = [mac({ scopes: { folders: 0, terminal: false, screen: true, chrome: true } }), mac({ id: "2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", name: "Laptop", online: false, paused: true })];
  await open();
  const rows = [...document.querySelectorAll<HTMLElement>("[data-work-place] [role=radio]")];
  expect(rows.map((row) => row.textContent)).toEqual(["Your server", "Mac mini", "Laptop"]);
  expect(choices()).toEqual([["server", "false"], [mac().id, "true"], ["2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", "false"]]);
  expect(q("[data-work-place] [role=img][aria-label='Websites only']")).toBeTruthy();
  expect(q("[data-work-place] [role=img][aria-label='Screen and apps']")).toBeTruthy();
  expect(document.querySelector("[data-work-place]")?.textContent).toContain("Paused");
  await click(rows[0]);
  await click(button("Create bot"));
  expect(created()).toEqual({ type: "newBot", work: { computer: "browser" } });
});

it("offers the one fix a lent computer needs, and says how when asked", async () => {
  fx.computers = [mac(), mac({ id: "2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", name: "Laptop", screenReady: false })];
  await open();
  expect([...document.querySelectorAll("[data-work-place-fix]")].map((fix) => [fix.getAttribute("data-work-place-fix"), fix.textContent])).toEqual([["chrome", "Connect Chrome"], ["screen", "Allow screen"]]);
  expect(choices()).toEqual([["server", "false"], [mac().id, "true"], ["2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", "false"]]);
  await click(q("[data-work-place-fix=chrome]"));
  expect(q("[data-work-place-help]")?.textContent).toContain("Use my Chrome without the mouse");
});

const LINK = { ...fx.pairing };
type Here = Record<string, unknown> & { targets: Array<Record<string, unknown>> };
/** The desktop app as this page sees it, lending the laptop the person is on. */
const desktop = (extra: Record<string, unknown> = {}, ownPage = false) => {
  let state: Here = {
    on: false, paused: false, name: "Borja's MacBook", device: "Mac", platform: "darwin", lendsScreen: true, folders: [], targets: [],
    screen: { ready: true, lent: true, reason: null, fix: null }, ...extra,
  };
  let tell: (summary: Here) => void = () => {};
  const change = async (next: Record<string, unknown>) => { state = { ...state, ...next }; await act(async () => tell(state)); };
  const answer = (next: Record<string, unknown>) => async () => { state = { ...state, ...next }; return state; };
  const target = { id: HERE, serverName: "Boat", paused: false, state: "online" };
  const bridge = {
    state: async () => state,
    onChanged: (callback: typeof tell) => { tell = callback; return () => {}; },
    addLink: vi.fn(answer({ on: true, targets: [target] })),
    pauseTarget: vi.fn(answer({ targets: [{ ...target, paused: true }] })),
    resumeTarget: vi.fn(answer({ targets: [target] })),
    openPrivacy: vi.fn(async () => state),
    addFolder: vi.fn(answer({ folders: [{ id: "f", name: "Kindle", write: false }] })),
  };
  vi.stubGlobal("ogb", { app: { version: "1", ownPage }, lending: bridge });
  return { bridge, change, target };
};
const HERE = "3c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const tick = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(3_100); }); await settle(); };
const clocked = async (run: () => Promise<void>) => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try { await run(); } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
};

it("This Mac is in the list: Use connects it with no link to carry, asks for what macOS wants there, and the bot moves by itself", () => clocked(async () => {
  const { bridge, change } = desktop({ screen: { ready: false, lent: true, reason: "permissions", fix: "allow", missing: ["accessibility", "screen"] } });
  await open();
  expect([...document.querySelectorAll("[data-work-place] [role=radio]")].map((row) => row.textContent)).toEqual(["Your server", "This Mac"]);
  await click(q("[data-use-here]"));
  expect(bridge.addLink).toHaveBeenCalledExactlyOnceWith(LINK.url);
  expect(q("[data-here-stage]")?.textContent).toContain("Connecting…");
  expect(q("[data-pairing-link]")).toBeNull();

  fx.computers = [mac({ id: HERE, name: "Borja's MacBook", screenReady: false })];
  await tick();
  expect([...document.querySelectorAll("[data-lend-permission]")].map((row) => row.textContent)).toEqual(["See the screenAllow", "Mouse and keyboardAllow"]);
  expect(choices()[1]).toEqual([HERE, "false"]);
  await click(q("[data-lend-permission=screen] button"));
  expect(bridge.openPrivacy).toHaveBeenLastCalledWith("screen");
  await change({ screen: { ready: false, lent: true, reason: "permissions", fix: "allow", missing: ["accessibility"] } });
  expect(q("[data-lend-permission=screen] [aria-label=Allowed]")).toBeTruthy();

  await change({ screen: { ready: true, lent: true, reason: null, fix: null } });
  fx.computers = [mac({ id: HERE, name: "Borja's MacBook", screenReady: true })];
  await tick();
  expect(choices()).toEqual([["server", "false"], [HERE, "true"]]);
  expect(q("[data-here-connected]")?.textContent).toContain("Works here now");
  await click(button("Kindle, drives and folders"));
  expect(q("[data-here-connected]")?.textContent).toContain("Kindle");
  await click(button("Pause on this Mac"));
  expect(bridge.pauseTarget).toHaveBeenCalledWith(HERE);
  expect(q("[data-use-here]")?.textContent).toBe("Resume");
  await click(q("[data-use-here]"));
  expect(bridge.resumeTarget).toHaveBeenCalledWith(HERE);
  await click(button("Create bot"));
  expect(created()).toEqual({ type: "newBot", work: { computer: "cloud", cloudBackend: "lent", lentComputerId: HERE } });
}));

it("stays where it was when the person says no, and says why it could not connect", () => clocked(async () => {
  const { bridge } = desktop();
  bridge.addLink.mockResolvedValueOnce(await bridge.state());
  await open();
  await click(q("[data-use-here]"));
  expect(q("[data-here-stage]")?.getAttribute("data-here-stage")).toBe("off");
  bridge.addLink.mockRejectedValueOnce(new Error("The server didn't answer"));
  await click(q("[data-use-here]"));
  expect(q("[data-here-stage] [role=alert]")?.textContent).toBe("The server didn't answer");
  expect(choices()[0]).toEqual(["server", "true"]);
}));

it("does not offer this computer to its own server, nor lists it twice once it is connected", () => clocked(async () => {
  desktop({}, true);
  await open();
  expect(q("[data-here-stage]")).toBeNull();
  await act(async () => root.unmount());
  root = createRoot(host);
  desktop({ on: true, targets: [{ id: HERE, serverName: "Boat", paused: false, state: "online" }] });
  fx.computers = [mac({ id: HERE, name: "Borja's MacBook" })];
  await open();
  expect([...document.querySelectorAll("[data-work-place] [role=radio]")].map((row) => row.textContent)).toEqual(["Your server", "This Mac"]);
}));

it("Another computer: one lend-only link to copy, then it says what is missing until that computer is ready", () => clocked(async () => {
  await open();
  await click(button("Add a computer"));
  expect(fx.calls.filter((call) => call.path === "/api/auth/pairing" && call.method === "POST").map((call) => call.body)).toEqual([expect.objectContaining({ scopes: ["lend"] })]);
  expect(q("[data-add-computer-guide]")?.textContent).toContain("Paste this link on the other computer");
  expect(button("Copy link")).toBeTruthy();
  expect(q("[data-add-computer-guide] a")?.getAttribute("href")).toContain("/releases/latest");
  expect(q("[data-guide-waiting]")?.textContent).toBe("Waiting for the other computer…");

  fx.open = [];
  await tick();
  expect(q("[data-add-computer-guide]")?.getAttribute("data-guide-status")).toBe("turnOn");
  expect(q("[data-guide-waiting]")?.textContent).toBe("Link pasted. Say yes on that computer.");
  expect(q("[data-pairing-link]")).toBeNull();

  fx.computers = [mac({ screenReady: false })];
  await tick();
  expect(q("[data-guide-connected]")?.textContent).toContain("Mac mini is connected. Allow its screen");
  expect(q("[data-allow-steps]")?.textContent).toContain("Accessibility");

  fx.computers = [mac({ screenReady: true })];
  await tick();
  expect(q("[data-guide-connected]")?.textContent).toContain("Mac mini is ready ✓");
  await click(button("Test connection"));
  expect(q("[data-connection-test=ok] img")?.getAttribute("src")).toBe("data:image/png;base64,c2NyZWVu");
  await click(button("Use Mac mini"));
  await click(button("Create bot"));
  expect(created()).toEqual({ type: "newBot", work: { computer: "cloud", cloudBackend: "lent", lentComputerId: mac().id } });
}));

it("Shared sign-ins is off by default and adds nothing", async () => {
  fx.browser = true;
  await open();
  expect(shared()?.getAttribute("aria-checked")).toBe("false");
  await click(button("Create bot"));
  expect(created()).toEqual({ type: "newBot", work: { computer: "browser" } });
  expect(fx.calls.some((call) => call.path === "/api/config")).toBe(false);
});

it("Shared sign-ins on, with no shared profile yet, makes one named Shared and puts the bot on it", async () => {
  fx.browser = true;
  await open();
  await click(shared());
  await click(button("Create bot"));
  const patch = fx.calls.find((call) => call.path === "/api/config" && call.method === "PATCH")?.body as { browserProfiles: Array<{ id: string; name: string }> };
  expect(patch.browserProfiles).toEqual([{ id: expect.stringMatching(/^profile-/), name: "Shared" }]);
  expect(created()).toEqual({ type: "newBot", work: { computer: "browser", browserProfile: patch.browserProfiles[0]!.id } });
});

it("Shared sign-ins on uses the shared profile there is", async () => {
  fx.browser = true;
  fx.profiles = [{ id: "profile-linkedin", name: "LinkedIn" }];
  await open();
  await click(shared());
  await click(button("Create bot"));
  expect(fx.calls.some((call) => call.path === "/api/config")).toBe(false);
  expect(created()).toEqual({ type: "newBot", work: { computer: "browser", browserProfile: "profile-linkedin" } });
});

it("shows no Shared sign-ins while the built-in browser is off", async () => {
  await open();
  expect(shared()).toBeNull();
});

it("Edit lets the person rename a lent computer and remove an old one after confirming", async () => {
  fx.computers = [mac(), mac({ id: "2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", online: false })];
  await open();
  await click(button("Edit"));
  const field = document.querySelector<HTMLInputElement>("[data-work-place-edit='" + mac().id + "'] input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "Mac mini salón");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { field.focus(); field.blur(); });
  await settle();
  expect(fx.calls.find((call) => call.method === "PATCH")).toMatchObject({ path: `/api/work-computers/${mac().id}`, body: { name: "Mac mini salón" } });
  await click(document.querySelector<HTMLButtonElement>("[data-work-place-edit='2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'] [data-panel-action=remove-computer]"));
  expect(fx.calls.some((call) => call.method === "DELETE")).toBe(false);
  await click(button("Remove"));
  expect(fx.calls.find((call) => call.method === "DELETE")?.path).toBe("/api/work-computers/2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed");
});
