// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState, Bot } from "@/state/store-types";

const fixture = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn(), state: {} as AppState }));
vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  api: fixture.api,
  useStore: () => ({ state: fixture.state, dispatch: fixture.dispatch }),
}));

const { initialState } = await import("@/state/store");
const { archiveBot } = await import("./bot-archive");
const { currentToasts, dismissToast } = await import("@/lib/toast");

const make = (id: string, extra: Partial<Bot> = {}): Bot => ({
  id, threadId: `${id}-thread`, name: id[0]!.toUpperCase() + id.slice(1), title: "", description: "", notifications: true,
  color: "green", unread: false, messages: [], modelSelection: { instanceId: "claude", model: "claude-opus-5-5" }, ...extra,
});
const scout = make("scout");
const nova = make("nova");

beforeEach(() => {
  for (const { id } of currentToasts()) dismissToast(id);
  fixture.api.mockReset();
  fixture.dispatch.mockReset();
  fixture.state = { ...initialState, bots: [scout, nova], selectedId: "scout" };
});

describe("archiving a bot", () => {
  const context = { bots: [scout, nova], selectedId: "scout", dispatch: fixture.dispatch };

  it("hides it, opens the next bot when it was on screen, and offers Undo", async () => {
    fixture.api.mockResolvedValueOnce({ bot: { ...scout, hidden: true } }).mockResolvedValueOnce({ bot: scout });
    await archiveBot(scout, context);
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/scout", { method: "PATCH", body: JSON.stringify({ hidden: true }) });
    expect(fixture.dispatch.mock.calls).toEqual([
      [{ type: "botPatched", bot: { ...scout, hidden: true } }],
      [{ type: "select", id: "nova" }],
    ]);
    const [shown] = currentToasts();
    expect(shown).toMatchObject({ text: "Scout archived", action: { label: "Undo" } });

    shown!.action!.onClick();
    await vi.waitFor(() => expect(currentToasts()).toHaveLength(2));
    expect(fixture.api).toHaveBeenLastCalledWith("/api/bots/scout", { method: "PATCH", body: JSON.stringify({ hidden: false }) });
    expect(fixture.dispatch).toHaveBeenLastCalledWith({ type: "select", id: "scout" });
  });

  it("stays on the open bot when another one is archived, and says why a failure failed", async () => {
    fixture.api.mockResolvedValueOnce({ bot: { ...nova, hidden: true } }).mockRejectedValueOnce(new Error("Server is offline"));
    await archiveBot(nova, context);
    expect(fixture.dispatch.mock.calls.map(([action]) => action.type)).toEqual(["botPatched"]);
    await archiveBot(nova, context);
    expect(currentToasts().at(-1)).toMatchObject({ tone: "danger", text: "Server is offline" });
  });
});
