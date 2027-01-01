import { describe, expect, it } from "vitest";
import { lendStatus } from "./lend-here";
import type { LendingState } from "./lending";

const target = (extra = {}) => ({ id: "here", serverName: "Boat", paused: false, state: "online" as const, ...extra });
const here = (extra: Partial<LendingState> = {}) => ({
  on: true, paused: false, device: "Mac", platform: "darwin", lendsScreen: true, folders: [], targets: [target()],
  screen: { ready: true, lent: true, reason: null, fix: null }, ...extra,
}) as unknown as LendingState;
const online = { id: "here", online: true, screenReady: true };
const lacking = (missing?: Array<"accessibility" | "screen">) => here({ screen: { ready: false, lent: true, reason: "permissions", fix: "allow", ...(missing ? { missing } : {}) } });

describe("where lending this computer stands", () => {
  it("knows this computer on this server by its target's id, never another server's target", () => {
    expect(lendStatus(here(), [online])).toEqual({ stage: "ready", id: "here", missing: [] });
    expect(lendStatus(here({ targets: [target({ id: "elsewhere" })] }), [online])).toEqual({ stage: "off", id: null, missing: [] });
    expect(lendStatus(here(), [], "here").stage).toBe("connecting");
  });

  it("is off before it joined, signed out or turned off, and paused from either pause", () => {
    expect(lendStatus(here({ targets: [] }), [online]).stage).toBe("off");
    expect(lendStatus(here({ on: false }), [online]).stage).toBe("off");
    expect(lendStatus(here({ targets: [target({ problem: "signed-out" })] }), [online]).stage).toBe("off");
    expect(lendStatus(here({ paused: true }), [online]).stage).toBe("paused");
    expect(lendStatus(here({ targets: [target({ paused: true })] }), [online]).stage).toBe("paused");
  });

  it("asks for what macOS lacks, both when an older app does not say which, and connects once all is given", () => {
    const waiting = [{ ...online, screenReady: false }];
    expect(lendStatus(lacking(["accessibility"]), waiting)).toMatchObject({ stage: "permissions", missing: ["accessibility"] });
    expect(lendStatus(lacking(), waiting)).toMatchObject({ stage: "permissions", missing: ["screen", "accessibility"] });
    expect(lendStatus(lacking([]), waiting).stage).toBe("connecting");
    expect(lendStatus(here(), waiting).stage).toBe("connecting");
  });

  it("asks for screen control when it is not lent or does not run", () => {
    expect(lendStatus(here({ lendsScreen: false }), [online])).toMatchObject({ stage: "permissions", missing: ["control"] });
    expect(lendStatus(here({ platform: "win32", screen: { ready: false, lent: false, reason: "not-running", fix: "start" } }), [{ ...online, screenReady: false }]))
      .toMatchObject({ stage: "permissions", missing: ["control"] });
  });
});
