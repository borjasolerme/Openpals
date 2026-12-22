import { describe, expect, it } from "vitest";
import { simpleRoomHeader } from "./room-panel";

describe("which rooms get the calm header", () => {
  const room = { dm: false };
  it("is a normal room on this desktop in Simple mode", () => {
    expect(simpleRoomHeader({ advanced: false, group: room, setupPending: false })).toBe(true);
  });

  it("keeps today's header in Advanced mode, in a DM and while the room is being set up", () => {
    expect(simpleRoomHeader({ advanced: true, group: room, setupPending: false })).toBe(false);
    expect(simpleRoomHeader({ advanced: false, group: { dm: true }, setupPending: false })).toBe(false);
    expect(simpleRoomHeader({ advanced: false, group: room, setupPending: true })).toBe(false);
  });
});
