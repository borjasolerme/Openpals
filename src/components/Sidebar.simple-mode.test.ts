import { Children, createElement, isValidElement, type ComponentProps, type KeyboardEvent, type MemoExoticComponent, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialState } from "@/state/store";
import type { AppState, Bot, Group } from "@/state/store-types";
import type { SidebarDensity } from "@/lib/sidebar-preferences";

const fixture = vi.hoisted(() => ({ advanced: false, admin: true as boolean | null, state: {} as Partial<AppState>, dispatch: vi.fn() }));
vi.mock("@/lib/interface-mode", async (original) => ({
  ...await original<typeof import("@/lib/interface-mode")>(),
  useAdvancedMode: () => fixture.advanced,
}));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => fixture.admin }));
vi.mock("./DesktopCapabilities", () => ({ useDesktopCapabilities: () => ({}) }));
vi.mock("react-dom", () => ({ createPortal: (node: ReactNode) => node }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({ state: { ...original.initialState, ...fixture.state }, dispatch: fixture.dispatch }) };
});

import { BotContextMenu } from "./SidebarBotMenu";
import { BotListItem, botRowProps, type BotRowProps } from "./SidebarBotRow";
import { GroupListItem } from "./SidebarGroupRow";
import { SidebarBotActivity, sidebarBotActivityTasks } from "./SidebarBotActivity";
import { noteTurnEvent, resetTurnLive } from "@/state/turn-status";
import type { RuntimeEvent } from "../../shared/runtime-events";
import { MenuItem } from "./ui/MenuItem";

const bot: Bot = {
  id: "atlas", threadId: "last-selected", name: "Atlas", title: "", description: "",
  notifications: true, color: "green", unread: true,
  modelSelection: { instanceId: "fake", model: "test" }, messages: [],
  projects: [{ id: "private-folder", name: "Quiet folder" }],
  tasks: [
    { threadId: "last-selected", title: "Last selected conversation", createdAt: 1 },
    { threadId: "idle-history", title: "Idle history", createdAt: 2, projectId: "private-folder" },
    { threadId: "approval", title: "Review permission", createdAt: 3, busy: false, activity: "waiting-on-you", projectId: "private-folder" },
    { threadId: "working", title: "Running job", createdAt: 4, busy: true, activity: "working" },
    { threadId: "queued", title: "Next job", createdAt: 5 },
    { threadId: "unread", title: "Finished reply", createdAt: 6, unread: true },
  ],
};
const densities: SidebarDensity[] = ["comfortable", "icons"];
const botRow = (BotListItem as MemoExoticComponent<(props: BotRowProps) => ReactNode>).type;
const rowProps = (density: SidebarDensity, candidate: Bot = bot) =>
  botRowProps({ ...initialState, ...fixture.state }, fixture.dispatch, candidate, { density, onMenu: vi.fn() });

type ElementProps = { children?: ReactNode; onClick?: (event: MouseEvent) => void; onKeyDown?: (event: KeyboardEvent) => void; [key: string]: unknown };
function findElement(tree: ReactNode, attribute: string, value: string): ReactElement<ElementProps> | undefined {
  for (const child of Children.toArray(tree)) {
    if (!isValidElement<ElementProps>(child)) continue;
    if (child.props[attribute] === value) return child;
    const found = findElement(child.props.children, attribute, value);
    if (found) return found;
  }
}

beforeEach(() => {
  fixture.advanced = false;
  fixture.admin = true;
  fixture.state = { bots: [bot], selectedId: "other-bot", activeView: "chat", pendingQueued: { queued: [{ queueId: "q", text: "next" }] } };
  fixture.dispatch.mockClear();
  vi.stubGlobal("window", { innerWidth: 1024, innerHeight: 768 });
  vi.stubGlobal("document", { body: {} });
  vi.stubGlobal("HTMLInputElement", class {});
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("bot-first sidebar", () => {
  it.each([false, true])("uses the selected mode for bot and room tool previews (advanced: %s)", (advanced) => {
    fixture.advanced = advanced;
    const messages: Bot["messages"] = [{ id: "step", role: "bot", kind: "activity", at: 1, tool: { name: "mcp__openpals__computer_batch", ok: true } }];
    const candidate = { ...bot, messages, tasks: [], projects: [] };
    const group: Group = { id: "room", threadId: "room-thread", name: "Team", memberIds: [bot.id], messages, defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 1 };
    const expected = advanced ? "mcp__openpals__computer_batch" : "Use the screen";
    const other = advanced ? "Use the screen" : "mcp__openpals__computer_batch";
    for (const markup of [
      renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", candidate))),
      renderToStaticMarkup(createElement(GroupListItem, { group, density: "comfortable", onMenu: vi.fn() })),
    ]) {
      expect(markup).toContain(expected);
      expect(markup).not.toContain(other);
    }
  });

  it.each([
    { advanced: true, density: "icons", size: 40, spacing: ["justify-center", "px-1", "py-1"] },
    { advanced: true, density: "comfortable", size: 32, spacing: ["gap-2.5", "py-1.5", "pl-2", "pr-9"] },
    { advanced: false, density: "comfortable", size: 42, spacing: ["gap-2.5", "rounded-xl", "pl-2", "pr-2", "md:h-13.5"] },
    { advanced: false, density: "icons", size: 36, spacing: ["h-13.5", "justify-center"] },
  ] as const)("sizes bot portraits and row spacing in $density density (advanced $advanced)", ({ advanced, density, size, spacing }) => {
    fixture.advanced = advanced;
    for (const avatar of [{}, { avatarUrl: "/api/attachments/portrait.png", avatarCrop: "circle" as const }]) {
      let tree: ReactNode;
      function Capture() { tree = botRow(rowProps(density, { ...bot, ...avatar })); return tree; }
      const markup = renderToStaticMarkup(createElement(Capture));
      const row = findElement(tree, "data-sidebar-bot-row", bot.id)!;
      expect(String(row.props.className).split(" ")).toEqual(expect.arrayContaining([...spacing]));
      expect(markup).toContain(avatar.avatarUrl
        ? `width="${size}" height="${size}"`
        : `width="${size}px" height="${size}px"`);
      // Simple draws its mascot larger than the 36px it takes in the row, so the text stays where it was.
      if (!advanced && density === "comfortable") expect(markup).toContain('<span class="relative flex shrink-0 -m-0.75">');
    }
  });

  {
    it.each(densities)("opens the bot's one conversation on mouse or keyboard, %s density", (density) => {
      let tree: ReactNode;
      function Capture() { tree = botRow(rowProps(density)); return tree; }
      renderToStaticMarkup(createElement(Capture));
      const row = findElement(tree, "data-sidebar-bot-row", bot.id)!;
      row.props.onClick!({ type: "click", target: {} } as MouseEvent);
      expect(fixture.dispatch).toHaveBeenCalledExactlyOnceWith({ type: "select", id: bot.id });
      expect(bot.threadId).toBe("last-selected");
      for (const key of ["Enter", " "]) {
        fixture.dispatch.mockClear();
        const preventDefault = vi.fn();
        row.props.onKeyDown!({ key, preventDefault } as unknown as KeyboardEvent);
        expect(preventDefault).toHaveBeenCalledOnce();
        expect(fixture.dispatch).toHaveBeenCalledExactlyOnceWith({ type: "select", id: bot.id });
      }
    });
  }

  it.each([false, true])("uses 14px medium names in Simple comfortable rows and 13px semibold otherwise (advanced %s)", (advanced) => {
    fixture.advanced = advanced;
    const markup = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...bot, tasks: [], projects: [] })));
    const name = markup.match(/<span class="flex min-w-0 grow items-center gap-1\.5 truncate text-ink ([^"]*)"/)?.[1];
    expect(name).toBe(advanced ? "text-base font-semibold" : "text-lg font-medium leading-5");
    expect(markup).toContain(advanced ? "truncate text-sm" : "truncate text-base");
  });

  it("puts the bot's role in its name line in Advanced mode", () => {
    fixture.advanced = true;
    const markup = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...bot, title: "Research" })));
    const nameLine = markup.match(/<span class="flex min-w-0 grow items-center gap-1\.5 truncate text-ink [^"]*">([\s\S]*?)<\/span><\/span><\/span>/)?.[1] ?? "";
    expect(nameLine.indexOf(">Atlas<")).toBeGreaterThan(-1);
    expect(nameLine.indexOf('data-testid="bot-role"')).toBeGreaterThan(nameLine.indexOf(">Atlas<"));
    expect(nameLine).toContain("Research");
    expect(renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable")))).not.toContain('data-testid="bot-role"');
  });

  it("ends a Simple row's preview line with its engine's faded mark, puts the unread dot in the middle of the row's end with both lines clear of it, and never moves the name", () => {
    fixture.state = { ...fixture.state, instances: [{ instanceId: "fake", driverKind: "claudeAgent", displayName: "Claude" }] as unknown as AppState["instances"] };
    const candidate = { ...bot, tasks: [], projects: [], unread: true, messages: [{ id: "m", role: "bot", kind: "text", text: "Done.", at: 1 }] } as Bot;
    let tree: ReactNode;
    function Capture() { tree = botRow(rowProps("comfortable", candidate)); return tree; }
    const markup = renderToStaticMarkup(createElement(Capture));
    const line = markup.slice(markup.indexOf(">Done.<"));
    expect(line).toMatch(/^>Done\.<\/span><\/span><span data-testid="model-badge" role="img" aria-label="Model: [^"]+ \(Claude\)" class="[^"]*\bms-auto\b[^"]*"><span data-provider-mark="brand" class="[^"]*\bopacity-60\b/);
    expect(line).toMatch(/^>Done\.<\/span><\/span><span data-testid="model-badge"[^>]*><span data-provider-mark="brand"[^>]*><svg[\s\S]*?<\/svg><\/span><\/span><\/div><span class="sr-only">Unread<\/span>/);
    const name = markup.slice(markup.indexOf('class="flex items-baseline justify-between gap-2 pr-2 max-md:pr-7 touch:pr-7"'), markup.indexOf(">Done.<"));
    expect(name).toMatch(/<span aria-hidden="true" data-row-dot="" class="pointer-events-none absolute inset-y-0 end-3 flex items-center transition-opacity group-hover:opacity-0 group-focus-within:opacity-0 touch:opacity-0 max-md:hidden"><span data-testid="unread-dot" title="Unread" class="size-2 shrink-0 rounded-full bg-accent"><\/span><\/span>/);
    expect(name).toContain('<span aria-hidden="true" title="Unread" class="hidden size-2 self-center max-md:block touch:block shrink-0 rounded-full bg-accent"></span>');
    expect(markup, "both lines end 20px earlier").toMatch(/class="min-w-0 flex-1 [^"]*\bme-5 max-md:me-0 touch:me-0"/);
    expect(markup.match(/data-provider-mark=/g)).toHaveLength(1);
    expect(line.slice(0, line.indexOf("data-provider-mark"))).not.toContain("title=");
    expect(String(findElement(tree, "data-sidebar-bot-row", bot.id)!.props.className)).not.toContain("group-hover:pr-9");
    expect(markup).not.toContain("group-hover:pr-7");
    expect(markup).toMatch(/data-bot-actions="atlas"[^>]*class="[^"]*\bright-2 top-1 translate-y-0\b/);
  });

  it("fades the collapsed rail's engine badge in both modes", () => {
    fixture.state = { ...fixture.state, instances: [{ instanceId: "fake", driverKind: "claudeAgent", displayName: "Claude" }] as unknown as AppState["instances"] };
    const candidate = { ...bot, tasks: [], projects: [] };
    const rail = renderToStaticMarkup(createElement(BotListItem, rowProps("icons", candidate)));
    expect(rail).toMatch(/<span data-testid="model-badge"[^>]*><span data-provider-mark="brand" class="[^"]*\bopacity-60\b/);
    fixture.advanced = true;
    const advanced = renderToStaticMarkup(createElement(BotListItem, rowProps("icons", candidate)));
    expect(advanced).toMatch(/<span data-testid="model-badge"[^>]*><span data-provider-mark="brand" class="[^"]*\bopacity-60\b/);
  });

  it("shows a waiting Simple row as an amber dot and preview, and a working picture as a ring-cut dot on the avatar, with no badge or live region", () => {
    const quiet = { ...bot, tasks: [], projects: [], unread: false };
    const waiting = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...quiet, activity: "waiting-on-you" })));
    expect(waiting).toContain('data-testid="waiting-dot" title="Waiting for you…" class="size-2 shrink-0 rounded-full bg-(--color-warning-dot)"');
    expect(waiting).not.toContain(">!<");
    expect(waiting).not.toContain("font-semibold text-warning");
    expect(waiting).not.toContain('role="status"');
    const working = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...quiet, busy: true, avatarUrl: "/api/attachments/cat.webp", avatarCrop: "circle" })));
    expect(working).toContain('data-testid="working-dot" title="Working" class="absolute ring-2 ring-[var(--row)] bottom-0.5 right-0.5 size-2 shrink-0 rounded-full bg-success"');
    expect(renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...quiet, busy: true }))), "a mascot shows it by moving").not.toContain("working-dot");
    expect(working).toContain('<span class="sr-only">Working</span>');
    expect(working).not.toContain('role="status"');
    expect(working).toContain("[--row:var(--color-panel)]");
  });

  it.each([false, true])("says the step a working bot is on in place of its last message, and its last message again once done (advanced: %s)", (advanced) => {
    fixture.advanced = advanced;
    resetTurnLive();
    const said: Bot["messages"] = [{ id: "hi", role: "bot", kind: "text", at: 1, text: "Here are the leads from Monday." }];
    const leads = { threadId: "leads", title: "Leads", createdAt: 1 };
    const candidate: Bot = { ...bot, threadId: "leads", messages: said, unread: false, projects: [], tasks: [{ ...leads, busy: true, activity: "working" }], busy: true };
    noteTurnEvent({ eventId: "e1", provider: "claudeAgent", threadId: "leads", createdAt: "2026-10-28T12:00:00.000Z", turnId: "t1",
      type: "turn.progress", activity: "command", itemId: "c1", target: "scrape.py", quiet: { kind: "busy" } } as RuntimeEvent);
    const working = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", candidate)));
    expect(working).toContain('<span dir="auto" data-sidebar-working-phrase="" class="truncate">Running a command</span>');
    expect(working, "the sidebar names the kind of step, never the command").not.toContain("scrape.py");
    expect(working, "the row's second line keeps its height: no taller dots").not.toContain("h-[1.5em]");
    expect(working).not.toContain("Monday");
    expect(working, "the row says the step alone, not how it is doing").not.toContain("busy, no output yet");
    const done = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...candidate, busy: false, tasks: [{ ...leads, busy: false, activity: "idle" }] })));
    expect(done).toContain("Here are the leads from Monday.");
    expect(done).not.toContain("scrape.py");
    resetTurnLive();
  });

  it("speaks for the conversation that is working when another one is open", () => {
    fixture.advanced = true;
    resetTurnLive();
    const candidate: Bot = { ...bot, threadId: "open", messages: [], unread: false, projects: [], busy: true,
      tasks: [{ threadId: "open", title: "Open", createdAt: 1 }, { threadId: "leads", title: "Leads", createdAt: 2, busy: true, activity: "working" }] };
    noteTurnEvent({ eventId: "e2", provider: "codex", threadId: "leads", createdAt: "2026-10-28T12:00:00.000Z", turnId: "t1",
      type: "turn.progress", activity: "web", itemId: "w1", target: "Acme construction leads" } as RuntimeEvent);
    expect(renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", candidate)))).toContain(">Searching the web</span>");
    resetTurnLive();
  });

  it("rings a focused row or group chat inside its edge in both modes", () => {
    const group: Group = { id: "room", threadId: "room-thread", name: "Launch", memberIds: [bot.id], messages: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 1 };
    const simple = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...bot, tasks: [], projects: [] }))) + renderToStaticMarkup(createElement(GroupListItem, { group, density: "comfortable", onMenu: vi.fn() }));
    expect(simple.match(/focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-focus/g)).toHaveLength(2);
    expect(simple).not.toContain("focus-visible:ring-accent/60");
    fixture.advanced = true;
    const advanced = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...bot, tasks: [], projects: [] })));
    expect(advanced).toContain("focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-focus");
    expect(advanced).not.toContain("focus-visible:ring-accent/60");
  });

  it("hides even the selected Simple row's actions until hover or focus, where Advanced keeps them shown", () => {
    fixture.state = { ...fixture.state, selectedId: bot.id, activeView: "chat" };
    const candidate = { ...bot, tasks: [], projects: [], unread: false };
    const simple = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", candidate)));
    expect(simple).toContain("[--row:var(--color-raised)]");
    expect(simple).toMatch(/data-bot-actions="atlas"[^>]*class="[^"]*\bpointer-events-none opacity-0 group-hover:pointer-events-auto/);
    expect(simple).toContain('class="flex items-baseline justify-between gap-2 pr-7"');
    fixture.advanced = true;
    expect(renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", candidate)))).toMatch(/data-bot-actions="atlas"[^>]*class="[^"]*\bpointer-events-auto opacity-100/);
  });

  it("marks an unread Simple group chat with the same dot as a bot row, said once for a screen reader", () => {
    const group: Group = { id: "room", threadId: "room-thread", name: "Launch", memberIds: [bot.id], messages: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: true, createdAt: 1 };
    const markup = renderToStaticMarkup(createElement(GroupListItem, { group, density: "comfortable", onMenu: vi.fn() }));
    const name = markup.slice(markup.indexOf('class="flex items-baseline justify-between gap-2 pr-2 max-md:pr-7 touch:pr-7"'));
    expect(name.indexOf('data-row-dot=""')).toBeLessThan(name.indexOf("</div>"));
    expect(markup.match(/data-testid="unread-dot"/g)).toHaveLength(1);
    expect(markup).toContain('<span class="sr-only">Unread</span>');
  });

  it("draws no engine mark for a bot with no AI yet or in a group chat, and a faded one in Advanced mode", () => {
    fixture.state = { ...fixture.state, instances: [{ instanceId: "fake", driverKind: "claudeAgent", displayName: "Claude" }] as unknown as AppState["instances"] };
    const candidate = { ...bot, tasks: [], projects: [] };
    expect(renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", { ...candidate, modelSelection: { instanceId: "none", model: "m" } })))).not.toContain("data-provider-mark");
    const group: Group = { id: "room", threadId: "room-thread", name: "Launch", memberIds: [bot.id], messages: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 1 };
    expect(renderToStaticMarkup(createElement(GroupListItem, { group, density: "comfortable", onMenu: vi.fn() }))).not.toContain("data-provider-mark");
    fixture.advanced = true;
    const advanced = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", candidate)));
    expect(advanced).toMatch(/data-testid="model-badge"[^>]*><span data-provider-mark="brand" class="[^"]*\bopacity-60\b/);
  });

  it("keeps a Simple row to its name, preview and one faded engine mark, naming role and engine in its tooltip", () => {
    const instances = [{ instanceId: "fake", driverKind: "claude", displayName: "Claude", models: { options: [{ id: "test", label: "Sonnet" }] } }] as unknown as AppState["instances"];
    fixture.state = { ...fixture.state, instances, selectedId: bot.id };
    const candidate = { ...bot, title: "Research", pinned: true, tasks: [], projects: [], messages: [{ id: "m", role: "bot", kind: "text", text: "Done.", at: 1 }] } as Bot;
    let tree: ReactNode;
    function Capture() { tree = botRow(rowProps("comfortable", candidate)); return tree; }
    const markup = renderToStaticMarkup(createElement(Capture));
    expect(markup).not.toContain('data-testid="bot-role"');
    expect(markup.match(/data-testid="model-badge"/g)).toHaveLength(1);
    expect(markup.match(/data-provider-mark=/g)).toHaveLength(1);
    expect(markup).not.toContain("lucide-pin");
    expect(markup).not.toMatch(/tabular-nums text-ink-secondary transition-opacity group-hover:opacity-0/);
    const row = findElement(tree, "data-sidebar-bot-row", bot.id)!;
    expect(row.props.title).toBe("Atlas · Research · Model: Sonnet (Claude)");
  });

  it.each([
    { advanced: false, density: "comfortable", face: 36, spacing: ["gap-2.5", "rounded-xl", "pl-2", "pr-2", "md:h-13.5"], name: "font-medium", preview: "text-base" },
    { advanced: false, density: "icons", face: 36, spacing: ["h-13.5", "justify-center"], name: "font-semibold", preview: "text-xs" },
    { advanced: true, density: "icons", face: 44, spacing: ["justify-center", "px-1", "py-1.5"], name: "font-semibold", preview: "text-xs" },
    { advanced: true, density: "comfortable", face: 32, spacing: ["gap-2", "py-1.5", "pl-6", "pr-9"], name: "font-semibold", preview: "text-xs" },
  ] as const)("sizes group chat rows in $density density (advanced $advanced)", ({ advanced, density, face, spacing, name, preview }) => {
    fixture.advanced = advanced;
    const group: Group = { id: "room", threadId: "room-thread", name: "Launch", memberIds: [bot.id], messages: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 1 };
    let tree: ReactNode;
    function Capture() { tree = (GroupListItem as unknown as { type: (props: ComponentProps<typeof GroupListItem>) => ReactElement }).type({ group, density, onMenu: vi.fn() }); return tree; }
    const markup = renderToStaticMarkup(createElement(Capture));
    const row = findElement(tree, "data-sidebar-group-row", group.id)!;
    expect(String(row.props.className).split(" ")).toEqual(expect.arrayContaining([...spacing]));
    expect(markup).toContain(`width="${face}px" height="${face}px"`);
    expect(markup).toMatch(new RegExp(`truncate text-lg text-ink ${name}`));
    expect(markup).toContain(`truncate text-ink-secondary ${preview}`);
  });

  it("keeps the queued dot small", () => {
    fixture.advanced = true;
    const queuedBot: Bot = {
      ...bot,
      unread: false,
      projects: [],
      tasks: [{ threadId: "queued", title: "Next job", createdAt: 5 }],
    };
    const markup = renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", queuedBot)));
    const queuedDot = markup.match(/<span[^>]*data-testid="queued-dot"[^>]*>/)?.[0] ?? "";
    expect(queuedDot).toContain("size-2.5");
    expect(queuedDot).toContain("bg-ink-secondary");
    expect(queuedDot).not.toContain("size-4");
    expect(queuedDot).not.toContain("size-5");
    expect(markup).toContain('class="truncate">Queued</span>');
    expect(markup).not.toContain("font-semibold text-warning");
    expect(markup).not.toContain("waiting-dot");
  });

  it.each(densities)("opens the bot's main thread, %s density", (density) => {
    const used = { ...bot, mainThreadId: "idle-history" };
    {
      const opened = { type: "switchTask", botId: bot.id, threadId: "idle-history" };
      const trees: ReactNode[] = [];
      function Capture() { const tree = botRow(rowProps(density, used)); trees.push(tree); return tree; }
      renderToStaticMarkup(createElement(Capture));
      for (const tree of trees) {
        const row = findElement(tree, "data-sidebar-bot-row", bot.id)!;
        fixture.dispatch.mockClear();
        row.props.onClick!({ type: "click", target: {} } as MouseEvent);
        expect(fixture.dispatch).toHaveBeenCalledExactlyOnceWith(opened);
        if (!row.props.onKeyDown) continue;
        fixture.dispatch.mockClear();
        row.props.onKeyDown({ key: "Enter", preventDefault: vi.fn() } as unknown as KeyboardEvent);
        expect(fixture.dispatch).toHaveBeenCalledExactlyOnceWith(opened);
      }
    }
  });

  it.each(densities)("draws a selected bot with no thread list or way to expand one in %s density", (density) => {
    fixture.state.selectedId = bot.id;
    const markup = renderToStaticMarkup(createElement(BotListItem, rowProps(density)));
    expect(markup).not.toContain("data-sidebar-thread-row");
    expect(markup).not.toContain("Expand Atlas threads");
  });

  it.each(densities)("in Advanced mode, has no thread browsing or creation, only a row for each thread that waits on the person, in %s density", (density) => {
    fixture.advanced = true;
    const markup = renderToStaticMarkup(createElement(BotListItem, rowProps(density)));
    expect(markup).not.toContain("data-sidebar-thread-row");
    expect(markup).not.toContain("data-sidebar-folder-row");
    expect(markup).not.toContain("Idle history");
    expect(markup).not.toContain("Quiet folder");
    expect(markup).not.toContain("New thread");
    expect(markup).not.toContain("New folder");
    expect(markup).not.toContain("Expand Atlas threads");
    expect(markup).toContain('data-testid="waiting-dot"');
    expect([...markup.matchAll(/data-sidebar-activity-row="([^"]+)"/g)].map((match) => match[1])).toEqual(["approval"]);
    expect(markup).toContain('aria-label="Atlas: Review permission · Waiting for you…"');
  });

  it("gives neither bot menu a thread item", () => {
    fixture.state = { ...fixture.state, selectedId: bot.id };
    for (const advanced of [false, true]) {
      fixture.advanced = advanced;
      const markup = renderToStaticMarkup(createElement(BotContextMenu, {
        menu: { botId: bot.id, x: 0, y: 0 }, onClose: vi.fn(), onArchive: vi.fn(), onDelete: vi.fn(),
      }));
      for (const gone of ["New thread", "New folder", "View threads", "Set as main thread", "Delete all threads", "Delete all conversations"]) expect(markup, gone).not.toContain(gone);
      expect(markup).toContain(advanced ? "Edit Profile" : "More");
    }
  });

  it("Edit profile opens the panel without naming a section", () => {
    fixture.advanced = true;
    let tree: ReactNode;
    // Called inside a render so its hooks run and the returned tree carries the items' handlers.
    function Capture() {
      tree = BotContextMenu({
        menu: { botId: bot.id, x: 0, y: 0 }, onClose: vi.fn(), onArchive: vi.fn(), onDelete: vi.fn(),
      });
      return tree;
    }
    const editProfile = () => {
      const items: ReactElement<ElementProps>[] = [];
      const walk = (node: ReactNode) => {
        for (const child of Children.toArray(node)) {
          if (!isValidElement<ElementProps>(child)) continue;
          if (child.type === MenuItem || child.props.role === "menuitem") items.push(child);
          walk(child.props.children);
        }
      };
      walk(tree);
      return items.find((item) => item.props.label === "Edit Profile" || Children.toArray(item.props.children).includes("Edit Profile"))!;
    };
    const render = () => renderToStaticMarkup(createElement(Capture));

    render();
    editProfile().props.onClick!({} as MouseEvent);
    expect(fixture.dispatch.mock.calls).toEqual([
      [{ type: "select", id: bot.id }],
      [{ type: "toggleSettings", open: true }],
    ]);

    fixture.dispatch.mockClear();
    fixture.state.sidePanel = "settings";
    render();
    editProfile().props.onClick!({} as MouseEvent);
    expect(fixture.dispatch.mock.calls).toEqual([[{ type: "select", id: bot.id }]]);
  });

  it.each(densities)("lists the bot with no thread tree in Simple mode, only a row for each thread that waits on the person, keeping its dots, in %s density", (density) => {
    const markup = renderToStaticMarkup(createElement(BotListItem, rowProps(density)));
    expect(markup).toContain(`data-sidebar-bot-row="${bot.id}"`);
    expect(markup).not.toContain("data-sidebar-thread-row");
    expect(markup).not.toContain("data-sidebar-folder-row");
    if (density === "icons") expect(markup).not.toContain("data-sidebar-bot-activity");
    else expect([...markup.matchAll(/data-sidebar-activity-row="([^"]+)"/g)].map((match) => match[1])).toEqual(["approval"]);
    expect(markup).toContain('data-testid="waiting-dot"');
    const sideOnly = renderToStaticMarkup(createElement(BotListItem, rowProps(density, { ...bot, tasks: [{ ...bot.tasks![0]!, threadId: bot.threadId, unread: false }, bot.tasks![5]!] })));
    expect(sideOnly, "a background conversation the person cannot open lights no dot").not.toContain('data-testid="unread-dot"');
    const unread = renderToStaticMarkup(createElement(BotListItem, rowProps(density, { ...bot, tasks: [{ ...bot.tasks![0]!, threadId: bot.threadId, unread: true }, bot.tasks![5]!] })));
    expect(unread).not.toContain("data-sidebar-activity-row");
    expect(unread).toContain('data-testid="unread-dot"');
  });

  it("does not change group collaboration histories or creation", () => {
    const group: Group = {
      id: "group", name: "Planning", threadId: "group-thread", memberIds: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 0, messages: [],
      tasks: [{ threadId: "group-thread", title: "Group conversation", createdAt: 1 }, { threadId: "group-earlier", title: "Earlier planning", createdAt: 0 }],
    };
    fixture.state.selectedId = group.id;
    const markup = renderToStaticMarkup(createElement(GroupListItem, { group, density: "comfortable", onMenu: vi.fn() }));
    expect(markup).toContain('data-sidebar-thread-row="group-thread"');
    expect(markup).toContain('aria-label="New thread"');
    expect(markup).toContain('aria-label="Collapse Planning threads"');
    const working = renderToStaticMarkup(createElement(GroupListItem, { group: { ...group, working: true }, density: "comfortable", onMenu: vi.fn() }));
    expect(working).toMatch(/<button type="button"[^>]* disabled="" aria-label="New thread"/);
    const single = renderToStaticMarkup(createElement(GroupListItem, { group: { ...group, tasks: [group.tasks![0]] }, density: "comfortable", onMenu: vi.fn() }));
    expect(single).not.toContain("Planning threads");
    expect(single).not.toContain('data-sidebar-thread-row=');
    const searched = renderToStaticMarkup(createElement(GroupListItem, {
      group: { ...group, tasks: [group.tasks![0]] }, density: "comfortable", query: "conversation", onMenu: vi.fn(),
    }));
    expect(searched).toContain('data-sidebar-thread-row="group-thread"');
  });
});

describe("group preview", () => {
  it("previews the last reply, not the digest receipt that follows it", () => {
    const group: Group = {
      id: "group", name: "Planning", threadId: "group-thread", memberIds: [], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 0,
      messages: [
        { id: "b1", role: "bot", kind: "text", text: "Plan drafted.", at: 2, from: { botId: "atlas", name: "Atlas", color: "green" } },
        { id: "d1", role: "bot", kind: "digest", text: "[digest] · tools: Write ×1", at: 3, digest: { turnId: "t1", tools: [{ name: "Write", count: 1 }], hookCoverage: "full" } },
      ] as Group["messages"],
      tasks: [{ threadId: "group-thread", title: "Group conversation", createdAt: 1 }],
    };
    const markup = renderToStaticMarkup(createElement(GroupListItem, { group, density: "comfortable", onMenu: vi.fn() }));
    expect(markup).toContain("Atlas: Plan drafted.");
    expect(markup).not.toContain("[digest]");
  });
});

describe("activity-only escape hatch", () => {
  it("includes waiting approvals even with busy false and never treats aggregate activity as every sibling's status", () => {
    const tasks = sidebarBotActivityTasks({ ...bot, busy: true, activity: "waiting-on-you" }, fixture.state.pendingQueued!);
    expect(tasks.map((task) => task.threadId)).toEqual(["approval", "working", "queued", "unread"]);
  });

  it("switches directly to the requested work and offers no thread-management actions", () => {
    let tree: ReactNode;
    function Capture() { tree = SidebarBotActivity({ bot, rowThreadId: bot.threadId, density: "comfortable", dispatch: fixture.dispatch }); return tree; }
    const markup = renderToStaticMarkup(createElement(Capture));
    findElement(tree, "data-sidebar-activity-row", "approval")!.props.onClick!({} as MouseEvent);
    expect(fixture.dispatch).toHaveBeenCalledExactlyOnceWith({ type: "switchTask", botId: bot.id, threadId: "approval" });
    expect(markup).not.toContain("Actions for");
    expect(markup).not.toContain("New thread");
    expect(markup).not.toContain("Delete");
  });

  it("drops the thread the bot's row already opens", () => {
    const selected = { ...bot, threadId: "approval" };
    expect(SidebarBotActivity({ bot: selected, rowThreadId: selected.threadId, density: "comfortable", dispatch: fixture.dispatch })).toBeNull();
  });

  it("offers a routine run's thread under its bot while it waits on the person, in both modes", () => {
    const runner: Bot = { ...bot, unread: false, threadId: "main", tasks: [
      { threadId: "main", title: "Main chat", createdAt: 1 },
      { threadId: "run", title: "Morning report", createdAt: 2, routineRunId: "run-1", activity: "waiting-on-you" },
    ] };
    const running: Bot = { ...runner, tasks: runner.tasks!.map((task) => task.routineRunId ? { ...task, busy: true, activity: "working" as const } : task) };
    const rows = (candidate: Bot) => renderToStaticMarkup(createElement(BotListItem, rowProps("comfortable", candidate))).split('data-sidebar-activity-row="run"').length - 1;
    for (const advanced of [false, true]) {
      fixture.advanced = advanced;
      expect(rows(runner)).toBe(1);
      expect(rows(running)).toBe(0);
    }
  });
});
